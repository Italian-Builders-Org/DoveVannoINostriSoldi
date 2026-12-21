#!/usr/bin/env python3
"""Subappalti autorizzati 2019-2025 dai dati aperti ANAC (BDNCP), incrociati con chi ha
partecipato alla gara e con gli affidamenti senza gara.

Usa lo stesso database di anac_offerta_unica.py, con in più le tabelle Partecipanti e
Subappalti. L'anno è quello dell'autorizzazione del subappalto; date mancanti o fuori dal
periodo restano fuori.

Controlli, tutti coperti da tests/etl/test_anac_subappalti.py:
  - perdente poi subappaltatore (solo CIG con un vincitore pubblicato): l'impresa ha presentato un'offerta propria nella stessa gara
    (come impresa singola o capogruppo di un raggruppamento), non è tra gli aggiudicatari e poi
    riceve un subappalto dal vincitore. I mandanti restano fuori: i Partecipanti non dicono a
    quale raggruppamento appartengono, quindi potrebbero far parte di quello vincitore. Il numero
    di concorrenti conta le offerte distinte (imprese singole, capogruppo e consorzi): in una gara
    con pochi concorrenti il caso pesa più che in una con centinaia di offerte;
  - subappaltatore uguale all'aggiudicatario dello stesso CIG: per legge non ha senso, è un
    errore di compilazione o un raggruppamento registrato male;
  - subappalti su affidamenti senza gara (stesso perimetro di anac_affidamenti_diretti.py);
  - coppie ricorrenti vincitore-subappaltatore, su più CIG.

Le persone fisiche (ditte individuali, codice fiscale di 16 caratteri) entrano nei conteggi ma
non sono nominate.

Uso:
  python3 anac_subappalti.py --db anac.db --out righe.json --sql seed.sql --fonte fonte.json
"""
from __future__ import annotations

import argparse
import json
import sqlite3
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import anac_offerta_unica as base  # noqa: E402
import anac_affidamenti_diretti as diretti  # noqa: E402

FONTE_ID = "anac_od_subappalti_perdenti"
ANNI = range(2019, 2026)
PERIODO = f"{min(ANNI)}-{max(ANNI)}"
TUTTE = "Tutte le gare"
# Ruoli con cui un'impresa presenta un'offerta propria.
RUOLI_OFFERTA = ("OPERATORE ECONOMICO MONOSOGGETTIVO", "MONOSOGGETTIVO", "MANDATARIA",
                 "02-MANDATARIA", "04-CAPOGRUPPO", "CONSORZIO STABILE")
FASCE = (("Fino a 5 concorrenti", 1, 5), ("Da 6 a 20 concorrenti", 6, 20), ("Oltre 20 concorrenti", 21, 10**9))
# Persone fisiche: codice di 16 caratteri, tipo di soggetto o titolo (vedi base.build_persone).
NO_PERSONA = "{0} not in (select cf from pf)"


def _ruoli_sql(col: str) -> str:
    return f"upper(trim({col})) in ({', '.join(repr(r) for r in RUOLI_OFFERTA)})"


def build(db: sqlite3.Connection) -> None:
    if not db.execute("select 1 from sqlite_master where name = 'ad'").fetchone():
        diretti.build(db)  # crea anche nm (nomi per codice fiscale)
    base.build_persone(db)  # ricalcolata sempre: il database può venire da un caricamento precedente
    db.create_function("sembra_codice", 1, base.sembra_codice, deterministic=True)
    ruoli_vincitori = " and ".join(f"upper(w.ruolo) not like '{r}'" for r in base.RUOLI_NON_VINCITORI)
    db.executescript(f"""
    -- Nomi per i soli codici fiscali coinvolti: prima gli Aggiudicatari (nm), poi Subappalti e
    -- Partecipanti, sempre il nome più frequente e senza il segnaposto.
    drop table if exists nms;
    create table nms as
    select cf, nome from (
      select cf, nome, row_number() over (partition by cf order by c desc, nome) rn from (
        select upper(trim(codice_fiscale)) cf, trim(denominazione) nome, count(*) c from (
          select codice_fiscale, denominazione from sub
          union all
          select codice_fiscale, denominazione from part where cig in (select cig from sub))
        where trim(denominazione) <> '' and upper(denominazione) not like '{base.NOME_SEGNAPOSTO}'
          and not sembra_codice(denominazione)
        group by 1, 2))
    where rn = 1 and cf not in (select cf from pf);
    create index if not exists inms on nms(cf);

    drop table if exists sb;
    create table sb as
    select distinct cig, upper(trim(codice_fiscale)) cf, cast(substr(data_autorizzazione, 1, 4) as int) anno
    from sub
    where trim(codice_fiscale) <> '' and substr(data_autorizzazione, 1, 4) between '{min(ANNI)}' and '{max(ANNI)}';
    create index if not exists isb on sb(cig);

    -- Tutti gli aggiudicatari del CIG (anche mandanti) e i soli capofila.
    drop table if exists wa;
    create table wa as select distinct cig, upper(trim(codice_fiscale)) cf from win
      where cig in (select cig from sb) and trim(codice_fiscale) <> '';
    create index if not exists iwa on wa(cig, cf);
    drop table if exists wc;
    create table wc as select distinct w.cig, upper(trim(w.codice_fiscale)) cf from win w
      where w.cig in (select cig from sb) and trim(w.codice_fiscale) <> '' and {ruoli_vincitori};
    create index if not exists iwc on wc(cig);

    -- Offerte distinte per gara.
    drop table if exists po;
    create table po as select distinct cig, upper(trim(codice_fiscale)) cf from part
      where cig in (select cig from sb) and trim(codice_fiscale) <> '' and {_ruoli_sql('ruolo')};
    create index if not exists ipo on po(cig, cf);
    drop table if exists nc;
    create table nc as select cig, count(*) n from po group by cig;
    create index if not exists inc on nc(cig);

    drop table if exists pe;
    create table pe as
    select sb.cig, sb.cf, sb.anno, nc.n concorrenti from sb
      join po on po.cig = sb.cig and po.cf = sb.cf
      join nc on nc.cig = sb.cig
    where exists (select 1 from wc where wc.cig = sb.cig)
      and not exists (select 1 from wa where wa.cig = sb.cig and wa.cf = sb.cf);
    """)


def _nome(db, cf: str) -> str:
    if base.tipo_persona(db, cf):
        return ""
    r = (db.execute("select nome from nm where cf = ?", (cf,)).fetchone()
         or db.execute("select nome from nms where cf = ?", (cf,)).fetchone())
    return r[0] if r else ""


def aggregate(db: sqlite3.Connection, *, min_coppia: int = 5, top: int = 50) -> list[dict]:
    righe: list[dict] = []

    def riga(*a, **k):
        r = base._riga(*a, **k)
        r["fonte_id"] = FONTE_ID
        righe.append(r)

    sa_cig = dict(db.execute("""
      select cig, denominazione_amministrazione_appaltante from (
        select cig, denominazione_amministrazione_appaltante, row_number() over (partition by cig order by src desc) rn
        from cig where cig in (select cig from sb)) where rn = 1"""))
    importo_cig = dict(db.execute(f"""
      select cig, cast(replace(nullif(trim(importo_lotto), ''), ',', '.') as real) from (
        select cig, importo_lotto, row_number() over (partition by cig order by src desc) rn
        from cig where cig in (select cig from pe)) where rn = 1"""))

    # 1. Andamento per anno di autorizzazione.
    for anno in ANNI:
        p = str(anno)
        n_sub, n_cig, n_imprese = db.execute(
            "select count(*), count(distinct cig), count(distinct cf) from sb where anno = ?", (anno,)).fetchone()
        stesso = db.execute("""select count(distinct sb.cig) from sb join wa on wa.cig = sb.cig and wa.cf = sb.cf
                               where sb.anno = ?""", (anno,)).fetchone()[0]
        senza_gara = db.execute("""select count(distinct sb.cig) from sb where sb.anno = ?
                                   and sb.cig in (select cig from ad)""", (anno,)).fetchone()[0]
        riga("subappalti", p, "sub_anno", TUTTE, "", n_sub, "subappalti")
        riga("cig", p, "sub_anno", TUTTE, "", n_cig, "CIG")
        riga("subappaltatori", p, "sub_anno", TUTTE, "", n_imprese, "imprese")
        riga("stesso_aggiudicatario", p, "sub_anno", TUTTE, "", stesso, "CIG", n_cig)
        riga("cig_senza_gara", p, "sub_anno", TUTTE, "", senza_gara, "CIG", n_cig)
        casi, cig_pe = db.execute("select count(*), count(distinct cig) from pe where anno = ?", (anno,)).fetchone()
        riga("casi", p, "sub_perdente", TUTTE, "", casi, "subappalti")
        riga("cig", p, "sub_perdente", TUTTE, "", cig_pe, "CIG", n_cig)

    # 2. Perdente poi subappaltatore: per fascia di concorrenti e casi nominati.
    for nome, lo, hi in FASCE:
        n = db.execute("select count(*) from pe where concorrenti between ? and ?", (lo, hi)).fetchone()[0]
        riga("casi", PERIODO, "sub_perdente_fasce", nome, "", n, "subappalti")
    dati = db.execute(f"""
      select pe.cig, pe.cf, pe.anno, pe.concorrenti, group_concat(wc.cf, ' ')
      from pe left join wc on wc.cig = pe.cig
      where {NO_PERSONA.format('pe.cf')}
      group by pe.cig, pe.cf""").fetchall()
    casi = []
    for c, cf, anno, conc, vincitori in dati:
        cfs = sorted((vincitori or "").split())
        vincitore = next((n for n in (_nome(db, v) for v in cfs) if n), "")
        if not vincitore:
            vincitore = next((k for k in (base.tipo_persona(db, v) for v in cfs) if k), "")
        imp = importo_cig.get(c)
        imp = imp if imp is not None and imp < diretti.IMPORTO_MASSIMO else None
        casi.append((conc, -(imp or 0), c, cf, anno, vincitore, imp))
    casi.sort()
    for conc, _, c, cf, anno, vincitore, imp in casi[:top]:
        sotto = f"{sa_cig.get(c, '')} | {vincitore} | {_nome(db, cf)}"
        nota = f"Subappalto autorizzato nel {anno}."
        if imp:
            nota += f" Base d'asta {round(imp):,} euro.".replace(",", ".")
        riga("concorrenti", PERIODO, "sub_perdente_record", c, sotto, conc, "offerte", nota=nota)

    # 3. Coppie ricorrenti vincitore-subappaltatore.
    dati = db.execute(f"""
      select wc.cf, sb.cf, count(distinct sb.cig) n, min(sb.anno), max(sb.anno)
      from sb join wc on wc.cig = sb.cig
      where wc.cf <> sb.cf and {NO_PERSONA.format('wc.cf')} and {NO_PERSONA.format('sb.cf')}
      group by wc.cf, sb.cf having n >= ? order by n desc, wc.cf, sb.cf""", (min_coppia,)).fetchall()
    # Alcuni subappaltatori non hanno una denominazione nel dataset: senza nome la coppia
    # non è riconoscibile e resta fuori dall'elenco.
    dati = [d for d in dati if _nome(db, d[0]) and _nome(db, d[1])][:top]
    chiavi = base._disambigua([(_nome(db, a), _nome(db, b)) for a, b, *_ in dati])
    for (va, vb), (a, b, n, a0, a1) in zip(chiavi, dati):
        stazioni = db.execute("""
          select count(distinct c.cf_amministrazione_appaltante) from cig c
          where c.cig in (select sb.cig from sb join wc on wc.cig = sb.cig where wc.cf = ? and sb.cf = ?)""", (a, b)).fetchone()[0]
        riga("cig", PERIODO, "sub_coppia", va, vb, n, "CIG", nota=f"Subappalti autorizzati tra il {a0} e il {a1}.")
        # I CIG pubblicati prima del 2019 non sono nell'elenco dei CIG: senza stazione nota
        # il conteggio manca (n.d.) invece di valere zero.
        if stazioni:
            riga("stazioni_distinte", PERIODO, "sub_coppia", va, vb, stazioni, "stazioni appaltanti", n)

    # 4. Subappaltatori con più CIG.
    dati = db.execute(f"""
      select sb.cf, count(distinct sb.cig) n, count(distinct wc.cf) nv from sb left join wc on wc.cig = sb.cig
      where {NO_PERSONA.format('sb.cf')} group by sb.cf order by n desc, sb.cf""").fetchall()
    dati = [d for d in dati if _nome(db, d[0])][:top]
    for (nome,), (_, n, nv) in zip(base._disambigua([(_nome(db, r[0]),) for r in dati]), dati):
        riga("cig", PERIODO, "sub_impresa", nome, "", n, "CIG")
        riga("vincitori_distinti", PERIODO, "sub_impresa", nome, "", nv, "imprese", n)
    return righe


def main(argv=None) -> None:
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--db", type=Path, required=True)
    ap.add_argument("--out", type=Path, required=True)
    ap.add_argument("--sql", type=Path, required=True)
    ap.add_argument("--fonte", type=Path, required=True)
    ap.add_argument("--min-coppia", type=int, default=5)
    ap.add_argument("--top", type=int, default=50)
    a = ap.parse_args(argv)
    db = base.open_db(a.db)
    build(db)
    righe = aggregate(db, min_coppia=a.min_coppia, top=a.top)
    base.check_privacy(righe)
    a.out.write_text(json.dumps(righe, ensure_ascii=False, indent=1), encoding="utf-8")
    n = base.write_sql(righe, json.loads(a.fonte.read_text(encoding="utf-8")), a.sql, fonte_id=FONTE_ID)
    print(json.dumps({"righe": len(righe), "statement": n}))


if __name__ == "__main__":
    main()
