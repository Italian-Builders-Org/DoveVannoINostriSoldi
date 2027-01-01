#!/usr/bin/env python3
"""Affidamenti senza gara 2019-2025: dove, chi li fa, con quale procedura e con quale motivo (ANAC).

Usa il database di anac_offerta_unica.py (CIG mensili e Aggiudicatari) e l'anagrafe IndicePA.

Regole, coperte da tests/etl/test_anac_senza_gara_territori.py:
- le quote contano tutte le procedure pubblicate da 40.000 euro in su, anche senza aggiudicatario. Nel 2025
  ANAC pubblica l'aggiudicatario di quasi tutti gli affidamenti diretti e di meno di un quarto delle gare
  aperte: una quota sui soli contratti aggiudicati gonfierebbe gli affidamenti diretti;
- restano fuori i CIG cancellati, i contratti attuativi e le adesioni ad accordi quadro e convenzioni, gli
  affidamenti in house e le modifiche di contratti in corso. La gara che istituisce un accordo quadro conta;
- le negoziate senza bando sommano tre codici ANAC, perché dal 2024 due confluiscono nel terzo;
- la sede della stazione appaltante viene da IndicePA (codice fiscale), non dalla provincia del CIG, che fino
  al 2023 è quasi sempre vuota. Le Regioni contano solo gli enti pubblici del territorio: ministeri, enti
  nazionali, società e gestori di servizi non dicono nulla della Regione in cui hanno la sede;
- i casi sopra soglia sono quelli di anac_affidamenti_diretti.py, senza cambiare la regola: solo contratti
  con un vincitore pubblicato, quelli senza sono contati a parte. Qui si legge il campo sull'urgenza: un motivo, «nessuna urgenza», «non applicabile» o vuoto sono risposte diverse.

Il payload completo non è versionato: nel repository resta solo la ricevuta.

Uso:
  python3 anac_senza_gara_territori.py --db anac.db --ipa enti.xlsx --write --code-sha SHA
"""
from __future__ import annotations

import argparse
import gzip
import hashlib
import json
import re
import sqlite3
import sys
from collections import Counter
from pathlib import Path
from typing import Any, Iterable

sys.path.insert(0, str(Path(__file__).resolve().parent))
import anac_affidamenti_diretti as diretti  # noqa: E402
import anac_offerta_unica as base  # noqa: E402

ROOT = Path(__file__).resolve().parents[2]
GEN = ROOT / "src/data/generated"
DEFAULT_SPEC = ROOT / "scripts/etl/specs/appalti-senza-gara.source.json"
DEFAULT_OUTPUT = GEN / "appalti-senza-gara.json"
DEFAULT_RECEIPT = GEN / "appalti-senza-gara.receipt.json"

ANNI = tuple(base.ANNI)
RECENTI = (2024, 2025)  # stesso tracciato ANAC e stessa soglia per tutto il periodo
MINIMO_STAZIONE = 20

FAMIGLIE = ("diretto", "negoziata", "ristretta", "aperta", "altra")
NEGOZIATE = ("PROCEDURA NEGOZIATA SENZA PREVIA PUBBLICAZIONE", "PROCEDURA NEGOZIATA PER AFFIDAMENTI SOTTO SOGLIA",
             "PROCEDURA NEGOZIATA SENZA PREVIA INDIZIONE DI GARA (SETTORI SPECIALI)")
FUORI = re.compile(r"ADESIONE|IN HOUSE|RAGGRUPPATE|VARIANT|SUPPLEMENTARI|^ACCORDO QUADRO$")

TIPI = {
    "comuni": ("Comuni e unioni di Comuni", ("L6", "L18", "L12")),
    "province": ("Province e Città metropolitane", ("L5", "L45")),
    "regioni": ("Regioni e Province autonome", ("L4",)),
    "sanita": ("Aziende sanitarie e ospedali", ("L7", "L8", "L22", "C12")),
    "scuole": ("Scuole", ("L33",)),
    "universita": ("Università, conservatori e accademie", ("L17", "L43", "L15", "L28")),
    "altri": ("Altri enti locali", ("L1", "L2", "L10", "L11", "L13", "L16", "L19", "L20", "L21", "L24", "L31", "L34", "L35",
                                    "L36", "L38", "L39", "L40", "L42", "L44", "C13", "C14")),
    "centrali": ("Ministeri, agenzie ed enti nazionali", ("C1", "C2", "C3", "C5", "C7", "C8", "C10", "C11", "C16", "C17", "L46", "L47")),
    "societa": ("Società pubbliche e gestori di servizi", ("L37", "SAG", "SA", "S01", "S01G", "C17G")),
    "assente": ("Non presenti in IndicePA", ()),
}
TIPO_DI = {codice: chiave for chiave, (_, codici) in TIPI.items() for codice in codici}
TERRITORIO = ("comuni", "province", "regioni", "sanita", "scuole", "universita", "altri")

CLASSI = {
    "urgenza": "Urgenza indicata nel campo dedicato",
    "collegamento": "Collegato a un contratto o a una gara precedente",
    "nessuna": "Risposta: nessuna urgenza",
    "nonApplicabile": "Risposta: non applicabile",
    "codiceSenzaTesto": "Codice «non applicabile» senza descrizione",
    "vuoto": "Campo vuoto",
}
NON_APPLICABILE = 7
CPV_GENERICO = "99999999"  # senza categoria merceologica le eccezioni per materia non si riconoscono


class SenzaGaraError(ValueError):
    pass


# ── Regole (testate una per una) ────────────────────────────────────────────

def famiglia(tipo: str | None) -> str | None:
    """Famiglia della procedura; None se non è una scelta del contraente da contare."""
    tipo = (tipo or "").strip().upper()
    if not tipo or FUORI.search(tipo):
        return None
    if tipo == "AFFIDAMENTO DIRETTO":
        return "diretto"
    if tipo in NEGOZIATE:
        return "negoziata"
    if tipo == "PROCEDURA APERTA":
        return "aperta"
    if tipo.startswith("PROCEDURA RISTRETTA"):
        return "ristretta"
    return "altra"


def attuativo(cig_quadro: str | None, modalita: str | None) -> int:
    """1 se il contratto attua un accordo quadro o una convenzione già aggiudicati."""
    testo = (modalita or "").upper()
    return int(bool((cig_quadro or "").strip()) or "DISCENDENTE" in testo or "ADESIONE" in testo)


def codice(testo: str | None) -> int | None:
    testo = (testo or "").strip()
    return int(float(testo)) if testo else None


def classe_motivo(flag: str | None, cod: str | None, descrizione: str | None, ipotesi: str | None) -> str:
    """Che cosa dice il record sul motivo. Il codice vale anche quando ANAC non scrive la descrizione."""
    numero = codice(cod)
    if numero is not None and numero != NON_APPLICABILE:
        return "urgenza"
    if codice(ipotesi):
        return "collegamento"
    if numero == NON_APPLICABILE:
        return "nonApplicabile" if (descrizione or "").strip() else "codiceSenzaTesto"
    return "nessuna" if (flag or "").strip() == "0" else "vuoto"


def nome_stazione(nome: str | None) -> str:
    """Due stazioni hanno il codice fiscale al posto del nome: i codici fiscali non si pubblicano."""
    testo = base._testo((nome or "").strip())
    return "Nome non indicato" if not testo or base.CF_NUMERICO.search(testo) or base.CF_PERSONA.search(testo.upper()) else testo


# ── Costruzione delle tabelle ───────────────────────────────────────────────

def build(db: sqlite3.Connection) -> None:
    """tc: una riga per procedura pubblicata. ss: i casi sopra soglia con i campi sul motivo."""
    db.create_function("famiglia", 1, famiglia, deterministic=True)
    db.create_function("attuativo", 2, attuativo, deterministic=True)
    db.create_function("classe_motivo", 4, classe_motivo, deterministic=True)
    diretti.build(db)  # sempre: una tabella rimasta da un'altra versione avrebbe soglie diverse
    db.executescript(f"""
    drop table if exists tc;
    create table tc as
    select cig, anno, importo, tipo, fam, sa_cf, sa_nome, provincia from (
      select cig, cast(anno_pubblicazione as int) anno, cast(replace(nullif(trim(importo_lotto), ''), ',', '.') as real) importo,
        upper(trim(tipo_scelta_contraente)) tipo, famiglia(tipo_scelta_contraente) fam,
        trim(cf_amministrazione_appaltante) sa_cf, trim(denominazione_amministrazione_appaltante) sa_nome,
        upper(trim(coalesce(provincia, ''))) provincia
      from (select *, row_number() over (partition by cig order by src desc) rn from cig)
      where rn = 1 and coalesce(DATA_CANCELLAZIONE, '') = '' and upper(coalesce(stato, '')) <> 'CANCELLATO'
        and not attuativo(cig_accordo_quadro, modalita_realizzazione))
    where fam is not null and importo >= 40000 and anno between {min(ANNI)} and {max(ANNI)};
    create index if not exists itc on tc(sa_cf);

    drop table if exists sv;
    create table sv as
    select cig, anno from ({diretti.CONTRATTI})
    where tipo = 'diretto' and soglia is not null and importo >= soglia and importo < {diretti.IMPORTO_MASSIMO}
      and motivo is null and cig not in (select cig from ad);

    drop table if exists ss;
    create table ss as
    select a.cig, a.anno, a.sa_cf, a.importo, a.soglia,
      classe_motivo(c.FLAG_URGENZA, c.COD_MOTIVO_URGENZA, c.MOTIVO_URGENZA, c.COD_IPOTESI_COLLEGAMENTO) classe,
      coalesce(c.cod_cpv, '') like '{CPV_GENERICO}%' generico, c.COD_MOTIVO_URGENZA cod, upper(trim(coalesce(c.IPOTESI_COLLEGAMENTO, ''))) ipotesi
    from (select cig, max(anno) anno, max(sa_cf) sa_cf, max(importo) importo, max(soglia) soglia
          from ad where sopra_soglia = 1 group by cig) a
    join (select *, row_number() over (partition by cig order by src desc) rn from cig
          where cig in (select cig from ad where sopra_soglia = 1)) c on c.cig = a.cig and c.rn = 1;
    """)


def read_ipa(rows: Iterable[tuple]) -> dict[str, tuple[str, str]]:
    """Codice fiscale -> (categoria, codice ISTAT del Comune della sede)."""
    rows = iter(rows)
    header = list(next(rows))
    cf, cat, istat = (header.index(n) for n in ("Codice_fiscale_ente", "Codice_Categoria", "Codice_comune_ISTAT"))
    out: dict[str, tuple[str, str]] = {}
    for row in rows:
        key = str(row[cf] or "").strip()
        if key and row[cat] not in TIPO_DI:
            raise SenzaGaraError(f"categoria IndicePA sconosciuta: {row[cat]}")
        if key:
            out.setdefault(key, (row[cat], str(row[istat] or "").zfill(6)))
    return out


def read_places(payload: dict[str, Any]) -> tuple[dict[str, int], list[dict], list[dict]]:
    """Comune -> posizione della provincia, più province e Regioni della mappa dei Comuni."""
    columns = payload["columns"]
    istat, province = columns.index("istat"), columns.index("province")
    return {row[istat]: row[province] for row in payload["rows"]}, payload["provinces"], payload["regions"]


# ── Aggregazione ────────────────────────────────────────────────────────────

def conta(gruppi: dict, chiave, fam: str, n: int, euro: float) -> None:
    cella = gruppi.setdefault(chiave, {f: [0, 0.0] for f in FAMIGLIE})
    cella[fam][0] += n
    cella[fam][1] += euro


def blocco(cella: dict | None) -> dict[str, list[int]]:
    cella = cella or {f: [0, 0.0] for f in FAMIGLIE}
    return {f: [cella[f][0], round(cella[f][1])] for f in FAMIGLIE}


def aggregate(db: sqlite3.Connection, ipa: dict[str, tuple[str, str]], places, spec: dict[str, Any]) -> dict[str, Any]:
    comune_provincia, province, regioni = places
    nomi = dict(db.execute("""select sa_cf, sa_nome from (select sa_cf, sa_nome, row_number() over
      (partition by sa_cf order by max(anno) desc, count(*) desc, sa_nome) rn from tc group by sa_cf, sa_nome) where rn = 1"""))

    def tipo(cf: str) -> str:
        return TIPO_DI[ipa[cf][0]] if cf in ipa else "assente"

    def sede(cf: str) -> int | None:
        return comune_provincia.get(ipa[cf][1]) if cf in ipa else None

    nazionale: dict = {}
    per_tipo: dict = {}
    per_regione: dict = {}
    per_provincia: dict = {}
    per_stazione: dict = {}
    grandi: dict = {}
    for cf, anno, fam, n, euro, oltre, euro_oltre in db.execute(f"""
        select sa_cf, anno, fam, count(*), coalesce(sum(case when importo < {diretti.IMPORTO_MASSIMO} then importo end), 0),
          sum(importo >= {diretti.IMPORTO_MASSIMO}), coalesce(sum(case when importo >= {diretti.IMPORTO_MASSIMO} then importo end), 0) from tc group by 1, 2, 3"""):
        conta(nazionale, anno, fam, n, euro)
        conta(grandi, anno, fam, oltre, euro_oltre)
        if anno in RECENTI:
            conta(per_tipo, tipo(cf), fam, n, euro)
            conta(per_stazione, cf, fam, n, euro)
        luogo = sede(cf)
        if tipo(cf) in TERRITORIO and luogo is not None:
            conta(per_regione, (province[luogo]["region"], anno), fam, n, euro)
            if anno in RECENTI:
                conta(per_provincia, luogo, fam, n, euro)

    casi = db.execute("select cig, anno, sa_cf, importo, soglia, classe, cod, ipotesi from ss order by anno, cig").fetchall()
    sopra_stazione = Counter(r[2] for r in casi)
    sopra_provincia: Counter = Counter()
    for r in casi:
        if tipo(r[2]) in TERRITORIO and sede(r[2]) is not None:
            sopra_provincia[sede(r[2])] += 1

    totale = lambda cella: sum(cella[f][0] for f in FAMIGLIE)  # noqa: E731
    elenco = sorted((cf for cf in set(per_stazione) | set(sopra_stazione)
                     if (cf in per_stazione and totale(per_stazione[cf]) >= MINIMO_STAZIONE) or cf in sopra_stazione),
                    key=lambda cf: (-(per_stazione[cf]["diretto"][0] if cf in per_stazione else 0), nomi.get(cf, ""), cf))
    posizione = {cf: i for i, cf in enumerate(elenco)}
    righe = []
    for cf in elenco:
        cella = blocco(per_stazione.get(cf))
        righe.append([nome_stazione(nomi.get(cf)), tipo(cf), sede(cf), cella["diretto"][0], cella["negoziata"][0],
                      sum(cella[f][0] for f in FAMIGLIE), cella["diretto"][1], sopra_stazione[cf]])

    urgenze = {}
    for cod, testo, n in db.execute("""select cast(cast(COD_MOTIVO_URGENZA as real) as int), upper(trim(MOTIVO_URGENZA)), count(*) from cig
        where trim(coalesce(MOTIVO_URGENZA, '')) <> '' group by 1, 2 order by 3"""):
        urgenze[cod] = testo
    motivi = Counter()
    for r in casi:
        if r[5] == "urgenza":
            motivi["urgenza", urgenze.get(codice(r[6]), "CODICE SENZA DESCRIZIONE")] += 1
        elif r[5] == "collegamento":
            motivi["collegamento", r[7].replace("U2019", "’")] += 1

    data = {
        "schemaVersion": 1, "datasetId": "appalti-senza-gara", "version": spec["version"], "observedAt": spec["observedAt"],
        "years": list(ANNI), "recentYears": list(RECENTI), "families": list(FAMIGLIE), "minimumStation": MINIMO_STAZIONE,
        "national": [{"year": a, **blocco(nazionale.get(a)), "oltre100Milioni": blocco(grandi.get(a))} for a in ANNI],
        "negotiatedCodes": [{"code": t, "years": [db.execute("select count(*) from tc where tipo = ? and anno = ?", (t, a)).fetchone()[0]
                                                  for a in ANNI]} for t in NEGOZIATE],
        "awardCoverage": [{"year": a, **copertura(db, a)} for a in ANNI],
        "withoutWinner": [db.execute("select count(*) from sv where anno = ?", (a,)).fetchone()[0] for a in ANNI],
        "byType": [{"id": k, "name": TIPI[k][0], **blocco(per_tipo.get(k))} for k in TIPI],
        "byRegion": [{"code": reg["code"], "name": reg["name"], "years": [blocco(per_regione.get((i, a))) for a in ANNI],
                      "sopraSoglia": sum(n for p, n in sopra_provincia.items() if province[p]["region"] == i)}
                     for i, reg in enumerate(regioni)],
        "byProvince": [{"code": p["code"], "name": p["name"], "sign": p["sign"], "region": regioni[p["region"]]["code"],
                        **blocco(per_provincia.get(i)), "sopraSoglia": sopra_provincia[i]} for i, p in enumerate(province)],
        "stations": {"columns": ["nome", "tipo", "provincia", "diretti", "negoziate", "procedure", "euroDiretti", "sopraSoglia"], "rows": righe},
        "reasons": {
            "classes": [{"id": k, "name": v, "years": [sum(1 for r in casi if r[5] == k and r[1] == a) for a in ANNI]} for k, v in CLASSI.items()],
            "genericCpv": [db.execute("select count(*) from ss where anno = ? and generico", (a,)).fetchone()[0] for a in ANNI],
            "detail": [{"class": k, "name": nome, "n": n} for (k, nome), n in sorted(motivi.items(), key=lambda x: (x[0][0], -x[1], x[0][1]))],
        },
        "cases": {"columns": ["cig", "anno", "stazione", "importo", "soglia", "classe"],
                  "rows": [[r[0], r[1], posizione[r[2]], round(r[3], 2), round(r[4]), r[5]] for r in casi]},
        "sources": spec["sources"],
    }
    reconcile(data, spec, db)
    return data


def copertura(db: sqlite3.Connection, anno: int) -> dict[str, float | None]:
    """Quota di procedure con un aggiudicatario pubblicato: spiega perché le quote non partono dai contratti aggiudicati."""
    out = {}
    for fam in ("diretto", "aperta"):
        n, con = db.execute("""select count(*), coalesce(sum(exists(select 1 from win where win.cig = tc.cig and trim(win.codice_fiscale) <> '')), 0)
          from tc where anno = ? and fam = ?""", (anno, fam)).fetchone()
        out[fam] = round(100 * con / n, 1) if n else None
    return out


def reconcile(data: dict[str, Any], spec: dict[str, Any], db: sqlite3.Connection) -> None:
    """Ogni scomposizione deve ridare il totale da cui parte."""
    recenti = [y for y in data["national"] if y["year"] in RECENTI]
    for fam in FAMIGLIE:
        nazionale = sum(y[fam][0] for y in recenti)
        if sum(t[fam][0] for t in data["byType"]) != nazionale:
            raise SenzaGaraError(f"{fam}: i tipi di ente non ridanno il totale nazionale")
        regioni = sum(r["years"][ANNI.index(a)][fam][0] for r in data["byRegion"] for a in RECENTI)
        if sum(p[fam][0] for p in data["byProvince"]) != regioni:
            raise SenzaGaraError(f"{fam}: le province non ridanno il totale delle Regioni")
        if regioni > sum(t[fam][0] for t in data["byType"] if t["id"] in TERRITORIO):
            raise SenzaGaraError(f"{fam}: le Regioni superano gli enti del territorio")
    for i, year in enumerate(data["national"]):
        if sum(c["years"][i] for c in data["negotiatedCodes"]) != year["negoziata"][0]:
            raise SenzaGaraError(f"{year['year']}: i codici delle negoziate non ridanno il totale")
    casi = len(data["cases"]["rows"])
    if casi != sum(sum(c["years"]) for c in data["reasons"]["classes"]) or casi != sum(r[7] for r in data["stations"]["rows"]):
        raise SenzaGaraError("i casi sopra soglia non tornano tra classi e stazioni appaltanti")
    atteso = spec.get("expectedCases")
    if atteso is not None and casi != atteso:
        raise SenzaGaraError(f"casi sopra soglia {casi}, attesi {atteso}")
    base.check_privacy([{"categoria": r[0], "dimensione": "stazione"} for r in data["stations"]["rows"]])


# ── Riga di comando ─────────────────────────────────────────────────────────

def serialize(data: dict[str, Any]) -> bytes:
    return (json.dumps(data, ensure_ascii=False, separators=(",", ":")) + "\n").encode("utf-8")


def main() -> int:
    parser = argparse.ArgumentParser(description=(__doc__ or "").splitlines()[0])
    parser.add_argument("--db", type=Path, required=True, help="database creato da anac_offerta_unica.py load")
    parser.add_argument("--ipa", type=Path, required=True, help="enti.xlsx di IndicePA")
    parser.add_argument("--spec", type=Path, default=DEFAULT_SPEC)
    parser.add_argument("--write", action="store_true")
    parser.add_argument("--code-sha")
    args = parser.parse_args()
    if args.write and not re.fullmatch(r"[0-9a-f]{40}", args.code_sha or ""):
        print("appalti-senza-gara: --write richiede --code-sha di 40 caratteri", file=sys.stderr)
        return 1
    import openpyxl

    spec = json.loads(args.spec.read_text(encoding="utf-8"))
    try:
        if hashlib.sha256(args.ipa.read_bytes()).hexdigest() != spec["ipa"]["sha256"]:
            raise SenzaGaraError("IndicePA: il file non corrisponde al source lock")
        ipa = read_ipa(openpyxl.load_workbook(args.ipa, read_only=True).active.iter_rows(values_only=True))
        places = read_places(json.loads(gzip.decompress((ROOT / spec["places"]["path"]).read_bytes())))
        db = base.open_db(args.db)
        build(db)
        payload = serialize(data := aggregate(db, ipa, places, spec))
    except SenzaGaraError as error:
        print(f"appalti-senza-gara: {error}", file=sys.stderr)
        return 1
    if args.write:
        DEFAULT_OUTPUT.write_bytes(payload)
        DEFAULT_RECEIPT.write_text(json.dumps({
            "schemaVersion": 1, "documentPath": DEFAULT_OUTPUT.relative_to(ROOT).as_posix(), "codeSha": args.code_sha,
            "sourceSha256": hashlib.sha256(payload).hexdigest(), "sourceBytes": len(payload), "version": spec["version"],
        }, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"appalti-senza-gara: {len(data['stations']['rows'])} stazioni, {len(data['cases']['rows'])} casi, {len(payload)} byte")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
