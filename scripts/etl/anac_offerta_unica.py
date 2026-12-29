#!/usr/bin/env python3
"""Gare vinte con una sola offerta, 2019-2025, dai dati aperti ANAC (BDNCP).

Incrocia tre dataset ANAC (CC BY-SA 4.0):
  - CIG mensili 2019-2025 (importo, procedura, CPV, stazione appaltante);
  - Aggiudicazioni (numero di offerte ammesse, importo aggiudicato);
  - Aggiudicatari (chi ha vinto, con il ruolo nel raggruppamento).

Il perimetro è quello della sezione concorrenza: procedure da 40.000 euro in su con un
confronto tra operatori. Restano fuori affidamenti diretti, adesioni ad accordi quadro e
convenzioni senza nuovo confronto, negoziate senza pubblicazione (dove la legge ammette
un solo invitato), servizi finanziari e assicurativi (CPV 66), concorsi, contraente generale
e CIG cancellati.

Scelte che cambiano i numeri, tutte coperte da test in tests/etl/test_anac_offerta_unica.py:
  - offerta unica = numero_offerte_ammesse pari a 1; 0 e vuoto sono "non indicato";
  - se un CIG ha più esiti vale il numero di offerte più alto (stima prudente);
  - vince il mandatario o l'operatore singolo, mai mandanti, ausiliarie o consorziate;
  - ANAC scrive "IMPRESA INESISTENTE" al posto del nome su migliaia di righe con codici
    fiscali validi: il nome si ricostruisce dagli altri record dello stesso codice;
  - il valore è il minimo tra base d'asta e importo aggiudicato, perché entrambi i campi
    contengono errori di battitura di due o tre ordini di grandezza;
  - farmaci e dispositivi medici (CPV 33) hanno una classifica separata: brevetti ed
    esclusive rendono l'offerta unica spesso inevitabile.

Nessun codice fiscale esce dallo script: le righe pubblicate contengono solo nomi.

Uso:
  python3 anac_offerta_unica.py fetch --spec specs/anac-cig-2007-2025.source.json --raw RAW
  python3 anac_offerta_unica.py load --raw RAW --db anac.db
  python3 anac_offerta_unica.py aggregate --db anac.db --out righe.json --sql seed.sql
"""
from __future__ import annotations

import argparse
import csv
import hashlib
import io
import json
import math
import re
import sqlite3
import sys
import time
import urllib.request
import zipfile
from pathlib import Path

ANNI = range(2019, 2026)
FONTE_ID = "anac_od_offerta_unica"
SOGLIA_IMPORTO = 40_000
BASE_URL = "https://dati.anticorruzione.it/opendata/download/dataset/{0}/filesystem/{0}_csv.zip"

COLONNE = {
    "cig": ["cig", "importo_lotto", "oggetto_principale_contratto", "tipo_scelta_contraente",
            "anno_pubblicazione", "cod_cpv", "cf_amministrazione_appaltante",
            "denominazione_amministrazione_appaltante", "provincia", "oggetto_lotto",
            "DATA_CANCELLAZIONE", "ESITO", "modalita_realizzazione", "stato",
            "mese_pubblicazione", "settore", "cig_accordo_quadro",
            # Usate da anac_senza_gara_territori.py.
            "FLAG_URGENZA", "COD_MOTIVO_URGENZA", "MOTIVO_URGENZA", "COD_IPOTESI_COLLEGAMENTO",
            "IPOTESI_COLLEGAMENTO", "luogo_istat"],
    "agg": ["cig", "numero_offerte_ammesse", "importo_aggiudicazione", "data_aggiudicazione_definitiva"],
    "win": ["cig", "ruolo", "codice_fiscale", "denominazione", "tipo_soggetto"],
    # Usate da anac_subappalti.py.
    "part": ["cig", "ruolo", "codice_fiscale", "denominazione", "tipo_soggetto"],
    "sub": ["cig", "cf_subappaltante", "data_autorizzazione", "codice_fiscale", "denominazione", "tipo_soggetto"],
}
ALTRI_DATASET = ("aggiudicazioni", "aggiudicatari", "partecipanti", "subappalti")

# Procedure in cui più operatori possono presentare offerta. Le negoziate senza previa
# pubblicazione restano fuori: lì un solo invitato è spesso previsto dalla legge
# (urgenza, esclusiva tecnica), quindi l'offerta unica non dice nulla sulla concorrenza.
PROCEDURE_CONFRONTO = (
    "PROCEDURA APERTA",
    "PROCEDURA RISTRETTA",
    "PROCEDURA RISTRETTA SEMPLIFICATA",
    "PROCEDURA RISTRETTA DERIVANTE DA AVVISI CON CUI SI INDICE LA GARA",
    "PROCEDURA NEGOZIATA PER AFFIDAMENTI SOTTO SOGLIA",
    "PROCEDURA NEGOZIATA CON PREVIA INDIZIONE DI GARA (SETTORI SPECIALI)",
    "PROCEDURA NEGOZIATA DERIVANTE DA AVVISI CON CUI SI INDICE UNA GARA",
    "PROCEDURA NEGOZIATA PREVIA PUBBLICAZIONE",
    "PROCEDURA COMPETITIVA CON NEGOZIAZIONE",
    "DIALOGO COMPETITIVO",
    "SISTEMA DINAMICO DI ACQUISIZIONE",
)

# Ruoli che non sono il vincitore: componenti di un raggruppamento o imprese di supporto.
RUOLI_NON_VINCITORI = ("%MANDANTE%", "%AUSILIARI%", "CONSORZIAT%", "%CONSORZIATA%",
                       "%ASSOCIATA%", "%COOPTATA%", "SUBAPPALTATORE%")

NOME_SEGNAPOSTO = "%INESISTENTE%"
CF_PERSONA = re.compile(r"\b[A-Z]{6}\d{2}[A-Z]\d{2}[A-Z]\d{3}[A-Z]\b")
CF_NUMERICO = re.compile(r"(?<!\d)\d{11}(?!\d)")

# Persone fisiche: contate ma mai nominate. Una ditta individuale o un professionista può
# avere una partita IVA di 11 cifre, quindi il codice di 16 caratteri non basta: valgono
# anche il tipo di soggetto dichiarato in qualunque dataset e il titolo professionale in testa
# al nome, se il nome non ha una forma societaria ("ING. ROSSI" sì, "ING. ROSSI S.R.L." no).
TIPI_DITTA = ("DITTA INDIVIDUALE", "DITTE INDIVIDUALI", "IMPRESE INDIVIDUALI ARTIGIANE",
              "IMPRESE INDIVIDUALI COMMERCIALI", "IMPRENDITORE INDIVIDUALE NON AGRICOLO",
              "IMPRENDITORE INDIVIDUALE AGRICOLO")
TIPI_PROFESSIONISTA = ("LIBERO PROFESSIONISTA", "LAVORATORI AUTONOMI - PROFESSIONISTI")
TITOLO = re.compile(r"^(ING|DOTT|DOTT\.?SSA|DR|AVV|ARCH|GEOM|RAG|PER\.?\s?IND|PROF|SIG|SIG\.?RA)\b\.?\s", re.I)
FORMA_SOCIETARIA = re.compile(
    r"\b(S\.?\s?R\.?\s?L|S\.?\s?P\.?\s?A|S\.?\s?N\.?\s?C|S\.?\s?A\.?\s?S|S\.?\s?C\.?\s?(A\.?\s?)?R\.?\s?L|SOC|SOCIETA|COOP\w*|"
    r"CONSORZI\w*|ONLUS|FONDAZIONE|ASSOCIAZIONE|ASSOCIATI|STUDIO|GMBH|LTD|SPA|SRL)\b", re.I)
DITTA, PROFESSIONISTA = "Ditta individuale", "Professionista"
# "INSEGNA DI COGNOME NOME": forma tipica della ditta individuale quando manca la forma societaria.
TITOLARE = re.compile(r"\sDI\s+[A-Z'’]+\s+[A-Z'’]+\s*$", re.I)
ENTE_PUBBLICO = re.compile(
    r"^(COMUNE|PROVINCIA|REGIONE|CITTA|UNIONE|UNIVERSITA|AZIENDA|ISTITUTO|ENTE|MINISTERO|AGENZIA|"
    r"AUTORITA|CAMERA|COMANDO|COMMISSARIO|PREFETTURA|TRIBUNALE|ORDINE|PARCO|ASP|ASL|ATS|ASST)\b", re.I)


def open_db(path: str | Path) -> sqlite3.Connection:
    db = sqlite3.connect(str(path))
    db.execute("pragma journal_mode=off")
    db.execute("pragma synchronous=off")
    for table, cols in COLONNE.items():
        db.execute(f"create table if not exists {table} ({', '.join(c + ' text' for c in cols)}, src text)")
    return db


def insert(db: sqlite3.Connection, table: str, rows, src: str = "") -> int:
    cols = COLONNE[table]
    batch, n = [], 0
    sql = f"insert into {table} values ({', '.join('?' * (len(cols) + 1))})"
    for row in rows:
        batch.append([(row.get(c) or "").strip() for c in cols] + [src])
        n += 1
        if len(batch) >= 50_000:
            db.executemany(sql, batch)
            batch = []
    if batch:
        db.executemany(sql, batch)
    db.commit()
    return n


def load_zip(db: sqlite3.Connection, table: str, path: Path) -> int:
    csv.field_size_limit(10**9)
    n = 0
    with zipfile.ZipFile(path) as z:
        for name in z.namelist():
            if not name.lower().endswith(".csv"):
                continue
            with z.open(name) as fh:
                reader = csv.DictReader(io.TextIOWrapper(fh, encoding="utf-8", errors="replace", newline=""), delimiter=";")
                n += insert(db, table, reader, src=path.name)
    return n


def choose_value(base: float | None, award: float | None) -> float | None:
    """Valore prudente di una gara: il minimo tra base d'asta e importo aggiudicato.

    Un'aggiudicazione 100 volte la base (o una base 1000 volte l'aggiudicato) è quasi sempre
    un errore di inserimento; il minimo evita che pochi refusi gonfino i totali.
    """
    valori = [v for v in (base, award) if v is not None and v > 0]
    return min(valori) if valori else None


def _num(expr: str) -> str:
    return f"cast(replace(nullif(trim({expr}), ''), ',', '.') as real)"


def sembra_codice(testo: str | None) -> int:
    """1 se il testo contiene un codice fiscale o una partita IVA."""
    return int(bool(CF_PERSONA.search((testo or "").upper()) or CF_NUMERICO.search(testo or "")))


def titolo_persona(nome: str | None) -> int:
    nome = (nome or "").strip()
    return int(bool(TITOLO.match(nome)) and not FORMA_SOCIETARIA.search(nome))


def ditta_dal_nome(nome: str | None) -> int:
    nome = (nome or "").strip()
    return int(bool(TITOLARE.search(nome)) and not FORMA_SOCIETARIA.search(nome)
               and not ENTE_PUBBLICO.match(nome))


def build_persone(db: sqlite3.Connection) -> None:
    """Tabella pf(cf, tipo) delle persone fisiche presenti come vincitori, offerenti o subappaltatori."""
    db.create_function("titolo_persona", 1, titolo_persona, deterministic=True)
    db.create_function("ditta_dal_nome", 1, ditta_dal_nome, deterministic=True)
    ditta = ", ".join(f"'{x}'" for x in TIPI_DITTA)
    prof = ", ".join(f"'{x}'" for x in TIPI_PROFESSIONISTA)
    parti = " union all ".join(f"""
        select upper(trim(codice_fiscale)) cf,
          case when upper(trim(tipo_soggetto)) in ({prof}) or titolo_persona(denominazione) then 2
               when length(trim(codice_fiscale)) = 16 or upper(trim(tipo_soggetto)) in ({ditta})
                    or ditta_dal_nome(denominazione) then 1 end k
        from {tab}""" for tab in ("win", "part", "sub"))
    db.executescript(f"""
    drop table if exists pf;
    create table pf as
    select cf, case when max(k) = 2 then '{PROFESSIONISTA}' else '{DITTA}' end tipo
    from ({parti}) where k is not null and cf <> '' group by cf;
    create unique index if not exists ipf on pf(cf);
    """)


def tipo_persona(db: sqlite3.Connection, cf: str) -> str | None:
    """"Ditta individuale" o "Professionista" se il codice è di una persona fisica, altrimenti None."""
    if len(cf or "") == 16:
        return DITTA
    r = db.execute("select tipo from pf where cf = ?", (cf,)).fetchone()
    return r[0] if r else None


def build_nomi(db: sqlite3.Connection) -> None:
    """Nome più frequente per codice fiscale, ignorando il segnaposto "IMPRESA INESISTENTE" e i
    nomi che sono a loro volta codici (record con le colonne invertite). Le persone fisiche
    restano senza nome: contano nei totali ma non compaiono in classifiche ed elenchi."""
    db.create_function("sembra_codice", 1, sembra_codice, deterministic=True)
    build_persone(db)
    db.executescript(f"""
    drop table if exists nm;
    create table nm as
    select cf, nome from (
      select cf, nome, row_number() over (partition by cf order by c desc, nome) rn from (
        select upper(trim(codice_fiscale)) cf, trim(denominazione) nome, count(*) c from win
        where trim(denominazione) <> '' and upper(denominazione) not like '{NOME_SEGNAPOSTO}'
          and not sembra_codice(denominazione)
        group by 1, 2))
    where rn = 1 and cf not in (select cf from pf);
    create index if not exists inm on nm(cf);
    """)


def build(db: sqlite3.Connection) -> None:
    build_nomi(db)
    db.create_function("choose_value", 2, choose_value, deterministic=True)
    procedure = ", ".join("'" + p.replace("'", "''") + "'" for p in PROCEDURE_CONFRONTO)
    ruoli = " and ".join(f"upper(w.ruolo) not like '{r}'" for r in RUOLI_NON_VINCITORI)
    db.executescript(f"""
    drop table if exists p;
    create table p as
    select cig, cast(anno_pubblicazione as int) anno, {_num('importo_lotto')} importo,
      oggetto_principale_contratto natura, tipo_scelta_contraente tipo, cod_cpv,
      cf_amministrazione_appaltante sa_cf, denominazione_amministrazione_appaltante sa_nome
    from (select *, row_number() over (partition by cig order by src desc) rn from cig)
    where rn = 1
      and cast(anno_pubblicazione as int) between {min(ANNI)} and {max(ANNI)}
      and {_num('importo_lotto')} >= {SOGLIA_IMPORTO}
      and tipo_scelta_contraente in ({procedure})
      and upper(modalita_realizzazione) not like '%SENZA SUCCESSIVO CONFRONTO%'
      and upper(modalita_realizzazione) not like 'CONCORSI%'
      and upper(modalita_realizzazione) not like '%CONTRAENTE GENERALE%'
      and coalesce(cod_cpv, '') not like '66%'
      and coalesce(DATA_CANCELLAZIONE, '') = '' and upper(coalesce(stato, '')) <> 'CANCELLATO';
    create index if not exists ip on p(cig);

    drop table if exists ag1;
    create table ag1 as
    select cig, max(cast(nullif(trim(numero_offerte_ammesse), '') as int)) noff,
      max({_num('importo_aggiudicazione')}) imp_agg
    from agg group by cig;
    create index if not exists iag1 on ag1(cig);


    drop table if exists ow;
    create table ow as
    select p.cig, p.anno, p.natura, p.cod_cpv, p.sa_cf, p.sa_nome, ag1.noff,
      choose_value(p.importo, ag1.imp_agg) valore, upper(trim(w.codice_fiscale)) wcf
    from p join ag1 on ag1.cig = p.cig join win w on w.cig = p.cig
    where ag1.noff >= 1 and trim(w.codice_fiscale) <> '' and {ruoli}
    group by p.cig, upper(trim(w.codice_fiscale));
    create index if not exists iow on ow(wcf);
    """)


_AMP = re.compile(r"&amp;", re.IGNORECASE)


def _testo(s):
    """Alcune denominazioni ANAC contengono "&AMP;" al posto di "&". Solo questa entità:
    una conversione HTML completa altererebbe nomi come "R&DE" o "B&NOT"."""
    return _AMP.sub("&", s) if isinstance(s, str) else s


def _riga(indicatore, periodo, dimensione, categoria, sottocategoria, valore, unita, n_base=None, nota=None):
    if isinstance(valore, float):
        valore = round(valore, 1)
    categoria, sottocategoria, nota = _testo(categoria), _testo(sottocategoria), _testo(nota)
    return {"fonte_id": FONTE_ID, "indicatore": indicatore, "periodo": periodo, "dimensione": dimensione,
            "categoria": categoria, "sottocategoria": sottocategoria, "valore": valore, "unita": unita,
            "n_base": n_base, "nota": nota}


def _quota(parte, totale):
    return round(100.0 * parte / totale, 1) if totale else None


def _disambigua(chiavi):
    """Due codici con lo stesso nome restano righe distinte: al secondo si aggiunge (2)."""
    visti, out = {}, []
    for k in chiavi:
        visti[k] = visti.get(k, 0) + 1
        out.append(k if visti[k] == 1 else (k[0] + f" ({visti[k]})",) + tuple(k[1:]))
    return out


def aggregate(db: sqlite3.Connection, *, min_gare: int = 10, top: int = 50) -> list[dict]:
    righe: list[dict] = []
    periodo = f"{min(ANNI)}-{max(ANNI)}"
    tutte = "Gare con confronto"

    perimetro = dict(db.execute("select anno, count(*) from p group by anno"))
    for anno in ANNI:
        n_perim = perimetro.get(anno, 0)
        esito, unica, valore = db.execute(
            "select count(*), coalesce(sum(noff = 1), 0), sum(case when noff = 1 then v end) from "
            "(select cig, max(noff) noff, max(valore) v from ow where anno = ? group by cig)", (anno,)).fetchone()
        p = str(anno)
        righe += [
            _riga("gare_perimetro", p, "offerta_unica_anno", tutte, "", n_perim, "CIG"),
            _riga("gare_con_esito", p, "offerta_unica_anno", tutte, "", esito, "CIG", n_perim),
            _riga("copertura_esiti", p, "offerta_unica_anno", tutte, "", _quota(esito, n_perim), "% CIG", n_perim),
            _riga("gare_offerta_unica", p, "offerta_unica_anno", tutte, "", unica, "CIG", esito),
            _riga("quota_offerta_unica", p, "offerta_unica_anno", tutte, "", _quota(unica, esito), "% CIG", esito),
            _riga("valore_offerta_unica", p, "offerta_unica_anno", tutte, "", round(valore or 0), "euro", unica),
        ]

    def classifica(dimensione: str, filtro_cpv: str):
        q = f"""
        select nm.nome, count(distinct ow.cig) n, sum(noff = 1) u, sum(case when noff = 1 then valore end) v,
          count(distinct sa_cf) nsa, min(anno), max(anno)
        from ow join nm on nm.cf = ow.wcf
        where {filtro_cpv}
        group by ow.wcf having n >= ? and u > 0
        order by u desc, n desc, nm.nome limit ?"""
        dati = db.execute(q, (min_gare, top)).fetchall()
        nomi = _disambigua([(r[0],) for r in dati])
        for (nome,), (_, n, u, v, nsa, a0, a1) in zip(nomi, dati):
            nota = f"Gare vinte tra il {a0} e il {a1} presso {nsa} stazioni appaltanti."
            righe.extend([
                _riga("gare_vinte", periodo, dimensione, nome, "", n, "CIG", nota=nota),
                _riga("gare_offerta_unica", periodo, dimensione, nome, "", u, "CIG", n),
                _riga("quota_offerta_unica", periodo, dimensione, nome, "", _quota(u, n), "% CIG", n),
                _riga("valore_offerta_unica", periodo, dimensione, nome, "", round(v or 0), "euro", u),
                _riga("stazioni_distinte", periodo, dimensione, nome, "", nsa, "stazioni appaltanti", n),
            ])

    classifica("offerta_unica_impresa", "coalesce(ow.cod_cpv, '') not like '33%'")
    classifica("offerta_unica_sanita_impresa", "coalesce(ow.cod_cpv, '') like '33%'")

    coppie = db.execute("""
      with t as (
        select sa_cf, wcf, count(distinct cig) n, sum(noff = 1) u, sum(case when noff = 1 then valore end) v,
          min(anno) a0, max(anno) a1
        from ow where coalesce(cod_cpv, '') not like '33%' group by sa_cf, wcf),
      s as (select sa_cf, count(distinct cig) tot from ow where coalesce(cod_cpv, '') not like '33%' group by sa_cf),
      sn as (select sa_cf, sa_nome from (
        select sa_cf, sa_nome, row_number() over (partition by sa_cf order by count(*) desc, sa_nome) rn
        from p group by sa_cf, sa_nome) where rn = 1)
      select sn.sa_nome, nm.nome, t.n, t.u, t.v, s.tot, t.a0, t.a1
      from t join s using (sa_cf) join sn using (sa_cf) join nm on nm.cf = t.wcf
      where t.n >= ? and t.u > 0
      order by t.u desc, t.n desc, sn.sa_nome, nm.nome limit ?""", (min_gare, top)).fetchall()
    chiavi = _disambigua([(r[0], r[1]) for r in coppie])
    for (sa, impresa), (_, _, n, u, v, tot, a0, a1) in zip(chiavi, coppie):
        nota = f"Gare tra il {a0} e il {a1}; la stazione ha {tot} gare con esito nel periodo."
        righe.extend([
            _riga("gare_vinte", periodo, "offerta_unica_coppia", sa, impresa, n, "CIG", nota=nota),
            _riga("gare_offerta_unica", periodo, "offerta_unica_coppia", sa, impresa, u, "CIG", n),
            _riga("valore_offerta_unica", periodo, "offerta_unica_coppia", sa, impresa, round(v or 0), "euro", u),
            _riga("quota_gare_stazione", periodo, "offerta_unica_coppia", sa, impresa, _quota(n, tot), "% CIG", tot),
        ])
    return righe


def check_privacy(righe) -> None:
    for r in righe:
        testo = " ".join(str(r.get(k) or "") for k in ("categoria", "sottocategoria", "nota"))
        if CF_PERSONA.search(testo.upper()) or CF_NUMERICO.search(testo):
            raise ValueError(f"codice fiscale nelle righe pubblicate: {r.get('dimensione')} {r.get('categoria')!r}")


def _lit(v):
    if v is None:
        return "null"
    if isinstance(v, bool):
        return "true" if v else "false"
    if isinstance(v, (int, float)):
        if isinstance(v, float) and (math.isnan(v) or math.isinf(v)):
            return "null"
        return str(v)
    return "'" + str(v).replace("'", "''") + "'"


def write_sql(righe, fonte: dict, path: Path, chunk: int = 400, fonte_id: str = FONTE_ID) -> int:
    cols = ["id", "nome", "ente", "url", "url_documento", "licenza", "licenza_url", "periodo",
            "copertura", "lacune", "consultata_il", "caricata"]
    stmts = [
        f"insert into dvns_appalti_concorrenza.fonti ({', '.join(cols)}) values\n("
        + ", ".join(_lit(fonte.get(c)) for c in cols) + ")\non conflict (id) do update set "
        + ", ".join(f"{c} = excluded.{c}" for c in cols[1:]) + ";",
        # Le classifiche cambiano composizione a ogni aggiornamento: si rimpiazzano per intero.
        f"delete from dvns_appalti_concorrenza.indicatori where fonte_id = {_lit(fonte_id)};",
    ]
    icols = ["fonte_id", "indicatore", "periodo", "dimensione", "categoria", "sottocategoria", "valore", "unita", "n_base", "nota"]
    for i in range(0, len(righe), chunk):
        vals = ",\n".join("(" + ", ".join(_lit(r[c]) for c in icols) + ")" for r in righe[i:i + chunk])
        stmts.append(f"insert into dvns_appalti_concorrenza.indicatori ({', '.join(icols)}) values\n{vals};")
    path.write_text("begin;\n" + "\n\n".join(stmts) + "\ncommit;\n", encoding="utf-8")
    return len(stmts)


def _download(url: str, dest: Path, tries: int = 5) -> None:
    for i in range(tries):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": "dvns-etl"})
            with urllib.request.urlopen(req, timeout=900) as r, open(dest, "wb") as f:
                while chunk := r.read(1 << 20):
                    f.write(chunk)
            if zipfile.is_zipfile(dest):
                return
            raise RuntimeError("la risposta non è uno ZIP")
        except Exception as exc:  # rete instabile: ritenta con attesa crescente
            print(f"nuovo tentativo {url}: {exc}", file=sys.stderr, flush=True)
            time.sleep(10 * (i + 1))
    raise SystemExit(f"download fallito: {url}")


def _sha256(path: Path) -> str:
    h = hashlib.sha256()
    with open(path, "rb") as f:
        while chunk := f.read(1 << 20):
            h.update(chunk)
    return h.hexdigest()


def fetch(spec_path: Path, raw: Path) -> dict:
    spec = json.loads(spec_path.read_text(encoding="utf-8"))
    raw.mkdir(parents=True, exist_ok=True)
    risorse = [(r["resourceUrl"], r.get("archiveSha256")) for r in spec["resources"] if r["year"] in ANNI]
    risorse += [(BASE_URL.format(n), None) for n in ALTRI_DATASET]
    manifest = {"scaricatoIl": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()), "file": []}
    for url, atteso in risorse:
        dest = raw / url.rsplit("/", 1)[1]
        if not dest.exists():
            _download(url, dest)
        sha = _sha256(dest)
        manifest["file"].append({"url": url, "byte": dest.stat().st_size, "sha256": sha,
                                 "uguale_alla_spec": None if atteso is None else sha == atteso})
    (raw / "manifest.json").write_text(json.dumps(manifest, indent=1), encoding="utf-8")
    return manifest


def load(raw: Path, db_path: Path) -> dict:
    db = open_db(db_path)
    conteggi = {}
    for zp in sorted(raw.glob("*.zip")):
        table = "cig" if zp.name.startswith("cig_csv_") else {"aggiudicazioni_csv.zip": "agg", "aggiudicatari_csv.zip": "win",
                                                                         "partecipanti_csv.zip": "part", "subappalti_csv.zip": "sub"}.get(zp.name)
        if table:
            conteggi[zp.name] = load_zip(db, table, zp)
            print(zp.name, conteggi[zp.name], flush=True)
    return conteggi


def main(argv=None) -> None:
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    sub = ap.add_subparsers(dest="cmd", required=True)
    f = sub.add_parser("fetch"); f.add_argument("--spec", type=Path, required=True); f.add_argument("--raw", type=Path, required=True)
    lo = sub.add_parser("load"); lo.add_argument("--raw", type=Path, required=True); lo.add_argument("--db", type=Path, required=True)
    ag = sub.add_parser("aggregate")
    ag.add_argument("--db", type=Path, required=True); ag.add_argument("--out", type=Path, required=True)
    ag.add_argument("--sql", type=Path, required=True); ag.add_argument("--fonte", type=Path, required=True)
    ag.add_argument("--min-gare", type=int, default=10); ag.add_argument("--top", type=int, default=50)
    a = ap.parse_args(argv)
    if a.cmd == "fetch":
        print(json.dumps(fetch(a.spec, a.raw), indent=1))
    elif a.cmd == "load":
        print(json.dumps(load(a.raw, a.db), indent=1))
    else:
        db = open_db(a.db)
        build(db)
        righe = aggregate(db, min_gare=a.min_gare, top=a.top)
        check_privacy(righe)
        a.out.write_text(json.dumps(righe, ensure_ascii=False, indent=1), encoding="utf-8")
        n = write_sql(righe, json.loads(a.fonte.read_text(encoding="utf-8")), a.sql)
        print(json.dumps({"righe": len(righe), "statement": n}))


if __name__ == "__main__":
    main()
