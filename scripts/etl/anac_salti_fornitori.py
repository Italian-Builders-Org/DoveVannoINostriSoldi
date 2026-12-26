#!/usr/bin/env python3
"""Fornitori passati da quasi zero a milioni di contratti pubblici e tornati a quasi zero (ANAC, BDNCP).

Legge i file CIG mensili ANAC dal 2007 e, dal database di anac_offerta_unica.py, le tabelle
Aggiudicazioni (agg) e Aggiudicatari (win).

Un "salto" richiede tutte queste condizioni:
  - almeno 3 milioni di euro di contratti pubblicati in un anno o in due anni di fila, tra il 2010 e il 2024;
  - in ogni anno precedente, dal 2007, non più di 300.000 euro;
  - in ogni anno successivo, almeno il 2025, di nuovo non più di 300.000 euro.
Nella storia prima e dopo entra tutto ciò che il registro attribuisce all'impresa: ogni ruolo (anche in
raggruppamento), accordi quadro, esiti senza data e contratti registrati con un altro codice ma con lo
stesso nome. Un aggiudicato sotto il 10% della base d'asta è quasi sempre un ribasso scritto al posto
dell'importo: nella storia vale la base. Meglio perdere un salto vero che indicarne uno falso.

Contano solo contratti d'appalto con un solo aggiudicatario e importi coerenti (aggiudicato tra il
10% e il 120% della base d'asta; valore prudente: il minore dei due). Fuori: cancellati, in house,
farmaci (CPV 336), assicurazioni (CPV 66), concessioni (il valore è l'incasso stimato dagli utenti)
e affidamenti diretti da un milione in su (quasi sempre errori di compilazione).

I salti in cui almeno il 10% del valore riguarda il Covid sono contati a parte: l'emergenza basta a
spiegarli. Il riconoscimento è sul testo di ogni contratto dal 2020 in poi: vaccini e sanificazioni si
compravano anche prima.

Per nome si pubblica solo chi è nel file dei casi verificati (specs/anac-salti-casi.json), e solo se
il registro conferma ogni condizione: salto non Covid, una sola offerta, e importo
uguale a quello dell'avviso di aggiudicazione sulla Gazzetta europea (TED). Se un caso non torna più,
l'elaborazione si ferma.

Uso:
  python3 anac_salti_fornitori.py --db salti.db --anac anac.db --cig cartella_zip_cig \\
    --casi specs/anac-salti-casi.json --out righe.json --sql seed.sql \\
    --fonte specs/anac-salti-fornitori.source.json
"""
from __future__ import annotations

import argparse
import csv
import io
import json
import re
import sqlite3
import sys
import zipfile
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import anac_offerta_unica as base  # noqa: E402

FONTE_ID = "anac_od_salti_fornitori"
ANNI = range(2010, 2025)  # il 2025 serve a vedere se dopo il salto si torna a quasi zero
STORIA = range(2007, 2027)
PERIODO = f"{min(ANNI)}-{max(ANNI)}"
MINIMO_SALTO = 3_000_000
MASSIMO_FUORI = 300_000
QUOTA_COVID = 0.1
TOLLERANZA_TED = 0.005
TUTTI = "Tutti i fornitori"
CAMPI_CIG = ("cig", "anno_pubblicazione", "importo_lotto", "tipo_scelta_contraente", "modalita_realizzazione", "cod_cpv",
             "denominazione_amministrazione_appaltante", "oggetto_lotto", "oggetto_gara", "stato", "DATA_CANCELLAZIONE")
SETTORI = {
    "45": "Lavori e cantieri", "34": "Mezzi di trasporto", "90": "Rifiuti e ambiente", "85": "Sanità e assistenza",
    "92": "Cultura, sport e tv", "42": "Macchinari", "50": "Manutenzione", "60": "Trasporti", "63": "Trasporti",
    "72": "Informatica", "48": "Informatica", "30": "Informatica", "09": "Energia e carburanti", "65": "Energia e carburanti",
    "55": "Alloggi e ristorazione", "15": "Alimentari", "33": "Dispositivi medici",
}
ALTRI_SETTORI = "Altri settori"
_COVID = re.compile(r"COVID|CORONA ?VIRUS|SARS|PANDEMI|VACCIN|MASCHERIN|TAMPON|GEL IGIENIZZ|SANIFICAZ|EPIDEMI", re.I)
_CONCESSIONE = re.compile(r"\bCONCESSION[EI]\b", re.I)
_FORME = re.compile(
    r"\b(SOCIETA A RESPONSABILITA LIMITATA|SOCIETA PER AZIONI|SOCIETA|SRLS|SRL|SPA|SNC|SAS|SCARL|UNIPERSONALE|"
    r"S R L S|S R L|S P A|S N C|S A S|IN BREVE|IN FORMA ABBREVIATA|IN SIGLA|CON SIGLA)\b")


def chiave_nome(nome: str | None) -> str:
    """Nome senza forma societaria e punteggiatura, per riconoscere la stessa impresa con un altro codice."""
    testo = re.sub(r"[^A-Z0-9]+", " ", (nome or "").upper().replace("À", "A").replace("A'", "A"))
    return re.sub(r"\s+", " ", _FORME.sub(" ", testo)).strip()


def covid(testo: str | None) -> int:
    return int(bool(_COVID.search(testo or "")))


def concessione(testo: str | None) -> int:
    return int(bool(_CONCESSIONE.search(testo or "")))


def settore(cpv: str | None) -> str:
    return SETTORI.get((cpv or "")[:2], ALTRI_SETTORI)


def crea_cig(db) -> None:
    db.executescript("""drop table if exists sl_c;
    create table sl_c (cig text primary key, anno int, base real, tipo, modo, cpv, sa, ogg, cancellato int) without rowid;""")


def riga_cig(r) -> tuple | None:
    """Dai campi ANAC (CAMPI_CIG, nell'ordine) alla riga di sl_c; None se l'importo è illeggibile o sotto soglia."""
    cig, anno, importo, tipo, modo, cpv, sa, lotto, gara, stato, cancellazione = ((x or "").strip() for x in r)
    try:
        valore = float(importo.replace(",", ".") or 0)
    except ValueError:
        return None
    if valore < base.SOGLIA_IMPORTO:
        return None
    ogg = lotto if gara in ("", lotto) else f"{lotto} | {gara}"
    return (cig, int(anno or 0), valore, tipo, modo.upper(), cpv, sa, ogg, int(bool(cancellazione) or stato.upper() == "CANCELLATO"))


def leggi_cig(path: Path) -> list[tuple]:
    csv.field_size_limit(10**9)
    out: list[tuple] = []
    with zipfile.ZipFile(path) as z:
        for nome in z.namelist():
            with z.open(nome) as fh:
                lettore = csv.reader(io.TextIOWrapper(fh, encoding="utf-8", errors="replace", newline=""), delimiter=";")
                testa = [c.strip("\ufeff") for c in next(lettore)]
                posto = [testa.index(c) for c in CAMPI_CIG]
                righe = (riga_cig([x[i] for i in posto]) for x in lettore if len(x) == len(testa))
                out.extend(r for r in righe if r)
    return out


def carica_cig(db, cartella: Path) -> None:
    crea_cig(db)
    # Ordine cronologico: se un CIG compare in più file vale l'ultimo.
    percorsi = sorted(cartella.glob("cig_csv_*.zip"), key=lambda p: p.stem[-7:])
    with ProcessPoolExecutor(4) as pool:
        for righe in pool.map(leggi_cig, percorsi):
            db.executemany("insert or replace into sl_c values (?,?,?,?,?,?,?,?,?)", righe)
    db.commit()


def build(db) -> None:
    """Richiede sl_c e, nello stesso database o in uno collegato, agg e win."""
    db.create_function("chiave_nome", 1, chiave_nome, deterministic=True)
    db.create_function("covid", 1, covid, deterministic=True)
    db.create_function("concessione", 1, concessione, deterministic=True)
    db.create_function("settore", 1, settore, deterministic=True)
    ruoli = " and ".join(f"upper(ruolo) not like '{r}'" for r in base.RUOLI_NON_VINCITORI)
    num = base._num
    tabelle = ("a", "w", "v", "y", "cand", "nk", "cod", "h", "s", "g", "r")
    db.executescript("".join(f"drop table if exists sl_{t};" for t in tabelle) + f"""
    create table sl_a (cig text primary key, agg real, data, offerte int) without rowid;
    insert into sl_a select cig, max({num('importo_aggiudicazione')}), max(data_aggiudicazione_definitiva),
      max(cast(nullif(trim(numero_offerte_ammesse), '') as int)) from agg group by cig;
    create table sl_w (cig text, cf text, vince int, primary key (cig, cf)) without rowid;
    insert into sl_w select cig, upper(trim(codice_fiscale)), max({ruoli}) from win where trim(codice_fiscale) <> '' group by 1, 2;
    create index isl_w on sl_w(cf);
    create table sl_v as
    select w.cf, c.cig, c.anno, c.tipo, c.cpv, c.sa, c.ogg, min(c.base, a.agg) val, a.offerte, a.data,
      c.anno >= 2020 and covid(coalesce(c.sa, '') || ' ' || coalesce(c.ogg, '')) cov
    from sl_c c join sl_w w on w.cig = c.cig and w.vince join sl_a a on a.cig = c.cig
    where c.anno between {min(ANNI)} and 2025 and not c.cancellato and c.modo = 'CONTRATTO D''APPALTO'
      and a.agg between c.base * 0.1 and c.base * 1.2
      and upper(c.tipo) not like '%IN HOUSE%' and c.tipo <> 'ND P1_19'
      and coalesce(c.cpv, '') not like '336%' and coalesce(c.cpv, '') not like '66%'
      and not (c.tipo like 'AFFIDAMENTO DIRETTO%' and c.base >= 1000000) and not concessione(c.ogg)
      and (select count(*) from sl_w x where x.cig = c.cig and x.vince) = 1;
    create index isl_v on sl_v(cf, anno);
    -- Prima selezione sui soli contratti confrontabili; la storia completa si controlla dopo, in sl_s.
    create table sl_y (cf text, anno int, v real, primary key (cf, anno)) without rowid;
    insert into sl_y select cf, anno, sum(val) from sl_v group by cf, anno;
    create table sl_cand as
    select * from (
      select y.cf, y.anno, y.anno + d.d fino, y.v + coalesce((select v from sl_y z where z.cf = y.cf and z.anno = y.anno + d.d and d.d > 0), 0) v
      from sl_y y join (select 0 d union select 1) d
      where y.anno + d.d < {max(ANNI) + 1}) c
    where v >= {MINIMO_SALTO} and not exists (
      select 1 from sl_y z where z.cf = c.cf and z.v > {MASSIMO_FUORI} and z.anno not between c.anno and c.fino);
    create table sl_nk as select distinct cf, chiave_nome(nome) k from (
      select distinct upper(trim(codice_fiscale)) cf, denominazione nome from win where trim(codice_fiscale) <> '');
    create index isl_nk on sl_nk(k); create index isl_nk2 on sl_nk(cf);
    create table sl_cod as select distinct cf cand, cf from sl_cand
    union select distinct k.cf, y.cf from (select distinct cf from sl_cand) k
      join sl_nk x on x.cf = k.cf and length(x.k) >= 4 join sl_nk y on y.k = x.k;
    create index isl_cod on sl_cod(cand);
    create table sl_h as
    select cand, cig, case when anno between {min(STORIA)} and {max(STORIA)} then anno else 0 end anno, v from (
      select x.cand, x.cig, coalesce(c.anno, cast(substr(a.data, 1, 4) as int), 0) anno,
        case when coalesce(a.agg, 0) < coalesce(c.base, 0) * 0.1 then c.base else coalesce(a.agg, 0) end v
      from (select distinct k.cand, w.cig from sl_cod k join sl_w w on w.cf = k.cf) x
        left join sl_c c on c.cig = x.cig left join sl_a a on a.cig = x.cig);
    create index isl_h on sl_h(cand, anno);
    create table sl_s as
    select k.*, coalesce((select max(t) from (select sum(v) t from sl_h h where h.cand = k.cf and h.anno < k.anno group by h.anno)), 0) prima,
      coalesce((select max(t) from (select sum(v) t from sl_h h where h.cand = k.cf and h.anno > k.fino group by h.anno)), 0) dopo
    from sl_cand k;
    delete from sl_s where prima > {MASSIMO_FUORI} or dopo > {MASSIMO_FUORI};
    -- Un'impresa ha un solo salto: il periodo più breve e, a parità, quello di valore più alto.
    delete from sl_s where rowid not in (
      select first_value(rowid) over (partition by cf order by fino - anno, v desc, anno) from sl_s);
    -- Codice fiscale e partita IVA della stessa impresa: un solo caso.
    create table sl_g as
    select s.cf, s.anno, s.fino, first_value(s.cf) over (partition by coalesce(n.k, s.cf) order by s.v desc, s.cf) capo
    from sl_s s left join (select cf, min(k) k from sl_nk where length(k) >= 4 group by cf) n on n.cf = s.cf;
    -- "solo": quota del salto senza concorrenti, cioè senza bando, con affidamento diretto o con una sola offerta.
    create table sl_r as
    select x.cf, s.anno, s.fino, x.v, x.n, x.solo, x.cov, s.prima, s.dopo,
      (select settore(cpv) from sl_v v where v.cf = x.cf and v.anno between s.anno and s.fino order by val desc, cig limit 1) settore
    from (select g.capo cf, sum(val) v, count(*) n,
            sum(case when upper(tipo) like '%SENZA PREVIA%' or tipo like 'AFFIDAMENTO DIRETTO%' or offerte = 1 then val else 0 end) solo,
            sum(val * cov) cov
          from sl_g g join sl_v v on v.cf = g.cf and v.anno between g.anno and g.fino group by g.capo) x
    join sl_s s on s.cf = x.cf;""")


def _data(iso: str) -> str:
    return "/".join(reversed(iso[:10].split("-")))


def verifica_caso(db, caso: dict) -> dict:
    """I numeri del caso dal registro; ValueError se una sola condizione di pubblicazione non regge."""
    cig = caso["cig"]
    c = db.execute("""select v.cf, r.anno, v.val, v.offerte, v.sa, v.data, r.v, r.n, r.cov, r.prima, r.dopo, r.fino
                      from sl_v v join sl_r r on r.cf = v.cf and v.anno between r.anno and r.fino where v.cig = ?""", (cig,)).fetchone()
    if not c:
        raise ValueError(f"{cig}: non è un salto nel registro")
    cf, anno, val, offerte, ente, data, totale, n, cov, prima, dopo, fino = c
    nomi = [k for (k,) in db.execute("select k from sl_nk where cf = ?", (cf,))]
    atteso = chiave_nome(caso["registro"])
    controlli = {
        "nome diverso dal registro": atteso and atteso in nomi,
        "contratti Covid": cov < totale * QUOTA_COVID,
        "più di una offerta": offerte == 1,
        "importo diverso dalla Gazzetta europea": abs(val - caso["ted"]["importo"]) <= val * TOLLERANZA_TED,
    }
    falliti = [k for k, ok in controlli.items() if not ok]
    if falliti:
        raise ValueError(f"{cig}: {', '.join(falliti)}")
    storia = dict(db.execute("select anno, sum(v) from sl_h where cand = ? and anno > 0 group by anno", (cf,)))
    storia |= dict(db.execute("""select anno, sum(val) from sl_v where cf in (select cf from sl_g where capo = ?)
                                 and anno between ? and ? group by anno""", (cf, anno, fino)))
    return {"anno": anno, "anni": fino - anno + 1, "valore": totale, "contratti": n, "contratto": val, "ente": ente, "data": _data(data or ""),
            "prima": prima, "dopo": dopo, "storia": storia}


def aggregate(db, casi=()) -> list[dict]:
    righe: list[dict] = []

    def riga(*a, **k):
        r = base._riga(*a, **k)
        r["fonte_id"] = FONTE_ID
        righe.append(r)

    pulito = f"cov < v * {QUOTA_COVID}"
    for anno in ANNI:
        tutti, n, v, solo = db.execute(f"""select count(*), coalesce(sum({pulito}), 0),
            coalesce(sum(case when {pulito} then v end), 0), coalesce(sum({pulito} and solo >= v * 0.5), 0) from sl_r where anno = ?""", (anno,)).fetchone()
        riga("covid", str(anno), "salto_anno", TUTTI, "", tutti - n, "imprese", tutti)
        riga("imprese", str(anno), "salto_anno", TUTTI, "", n, "imprese", tutti)
        riga("valore", str(anno), "salto_anno", TUTTI, "", round(v), "euro", n)
        riga("senza_confronto", str(anno), "salto_anno", TUTTI, "", solo, "imprese", n)
    for nome, n, v in db.execute(f"select settore, count(*), sum(v) from sl_r where {pulito} group by 1 order by 2 desc, 1").fetchall():
        riga("imprese", PERIODO, "salto_settore", nome, "", n, "imprese")
        riga("valore", PERIODO, "salto_settore", nome, "", round(v), "euro", n)

    for caso in casi:
        c, nome, anno = verifica_caso(db, caso), caso["nome"], None
        anno = str(c["anno"])

        def r(ind, val, unita="euro", periodo=anno, base_n=None, nota=None):
            riga(ind, periodo, "salto_caso", nome, "", val, unita, base_n, nota)
        r("valore", round(c["valore"]), base_n=c["contratti"])
        r("anni_del_salto", c["anni"], "anni")
        r("anno_migliore_prima", round(c["prima"]))
        r("anno_migliore_dopo", round(c["dopo"]))
        r("contratto", round(c["contratto"]), nota=f"{caso['cig']} | {c['ente']} | {c['data']}")
        r("gazzetta_ue", round(caso["ted"]["importo"]), nota=caso["ted"]["avviso"])
        for a in STORIA:
            r("storia", round(c["storia"].get(a, 0)), periodo=str(a))
        sede = caso["sede"]
        for ind in ("lat", "lon"):
            r(f"sede_{ind}", 0, "gradi", nota=f"{sede['indirizzo']} | {sede['precisione']} | {sede['fonte']}")
            righe[-1]["valore"] = sede[ind]  # cinque decimali: _riga ne terrebbe uno
        for chiave in ("oggetto", "durata", "contesto", "dimensione", "oggi"):
            if caso.get(chiave):
                r(chiave, None, "testo", nota=" | ".join(caso[chiave]))
        for i, immagine in enumerate(caso.get("immagini", ()), 1):
            riga("immagine", anno, "salto_caso", nome, str(i), None, "testo", None, " | ".join(immagine))
    return righe


def main(argv=None) -> None:
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    for nome in ("db", "anac", "cig", "casi", "out", "sql", "fonte"):
        ap.add_argument(f"--{nome}", type=Path, required=nome != "cig", help="se manca, usa i CIG già caricati" if nome == "cig" else None)
    a = ap.parse_args(argv)
    db = sqlite3.connect(f"file:{a.db}", uri=True)
    for p in ("cache_size=-3000000", "temp_store=memory", "journal_mode=off", "synchronous=off"):
        db.execute(f"pragma {p}")
    db.execute("attach ? as anac", (f"file:{a.anac}?mode=ro",))
    if a.cig:
        carica_cig(db, a.cig)
    build(db)
    righe = aggregate(db, json.loads(a.casi.read_text(encoding="utf-8"))["casi"])
    base.check_privacy(righe)
    a.out.write_text(json.dumps(righe, ensure_ascii=False, indent=1), encoding="utf-8")
    n = base.write_sql(righe, json.loads(a.fonte.read_text(encoding="utf-8")), a.sql, fonte_id=FONTE_ID)
    print(json.dumps({"righe": len(righe), "statement": n}))


if __name__ == "__main__":
    main()
