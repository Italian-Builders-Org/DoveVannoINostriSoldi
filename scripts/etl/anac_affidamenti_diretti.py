#!/usr/bin/env python3
"""Affidamenti senza gara, 2019-2025, dai dati aperti ANAC (BDNCP): chi li riceve e dove i
record non tornano con le regole.

Usa lo stesso database di anac_offerta_unica.py (CIG mensili e Aggiudicatari). Due famiglie:
  - affidamenti diretti puri ("AFFIDAMENTO DIRETTO");
  - procedure negoziate senza previa pubblicazione (un solo invitato ammesso dalla legge in
    casi di urgenza, esclusiva tecnica, gara deserta).

Restano fuori i contratti attuativi di accordi quadro e convenzioni (hanno un CIG di accordo
quadro o la modalità lo dice): ANAC li registra spesso come affidamento diretto, ma il
confronto è avvenuto nella gara dell'accordo. Fuori anche in house, adesioni, varianti e
CIG cancellati.

Controlli, tutti coperti da tests/etl/test_anac_affidamenti_diretti.py:
  - sopra soglia: affidamento diretto in settori ordinari con importo pari o superiore alla
    soglia in vigore nel mese di pubblicazione. Servizi e forniture: 40.000 euro fino a giugno
    2020, 75.000 fino a maggio 2021 (DL 76/2020), 139.000 fino a giugno 2023 (DL 77/2021),
    140.000 da luglio 2023 (D.Lgs. 36/2023). Lavori: 150.000 euro. Nei mesi di passaggio vale la
    soglia più alta, per non segnalare casi in regola. I settori speciali hanno regole proprie e
    non sono controllati;
  - frazionamento, solo 2024-2025 (dal 2024 ANAC pubblica tutti i CIG, anche sotto 40.000 euro):
    almeno due affidamenti diretti della stessa stazione alla stessa impresa, nella stessa
    categoria CPV (prime tre cifre) e nello stesso mese, ciascuno sotto soglia ma con somma pari o
    superiore alla soglia;
  - vicino alla soglia: affidamenti diretti per fasce da 1.000 euro attorno a 140.000 (servizi e
    forniture) e 150.000 (lavori), da luglio 2023. Un accumulo appena sotto la soglia è il segno
    statistico di importi tagliati su misura.

Importi da verificare: un affidamento senza gara da 100 milioni di euro in su è quasi sempre un
errore di compilazione (spesso la partita IVA dell'impresa scritta nel campo importo). Questi CIG
restano nei conteggi, ma escono da somme, soglie e classifiche e sono elencati a parte, con
l'indicazione dei casi in cui l'importo coincide con la partita IVA dell'aggiudicatario.

Le ditte individuali (codice fiscale di 16 caratteri) entrano nei conteggi ma non sono nominate.

Classifiche di imprese e coppie stazione-impresa sugli affidamenti da 40.000 euro in su (soglia
comparabile tra gli anni). Farmaci e dispositivi (CPV 33) ed energia e utenze (CPV 09 e 65)
hanno classifiche separate.

Uso:
  python3 anac_affidamenti_diretti.py --db anac.db --out righe.json --sql seed.sql --fonte fonte.json
"""
from __future__ import annotations

import argparse
import json
import sqlite3
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import anac_offerta_unica as base  # noqa: E402

FONTE_ID = "anac_od_affidamenti_diretti"
ANNI = range(2019, 2026)
ANNI_FRAZIONAMENTO = (2024, 2025)
SOGLIA_LAVORI = 150_000
PERIODO = f"{min(ANNI)}-{max(ANNI)}"
TUTTE = "Tutte le stazioni"
IMPORTO_MASSIMO = 100_000_000


def soglia(natura: str, anno: int, mese: int, settore: str) -> float | None:
    """Soglia dell'affidamento diretto in vigore nel mese (settori ordinari)."""
    if "SPECIAL" in (settore or "").upper():
        return None
    natura = (natura or "").upper()
    if natura == "LAVORI":
        return SOGLIA_LAVORI
    if natura not in ("SERVIZI", "FORNITURE"):
        return None
    ym = anno * 100 + mese
    if ym <= 202006:
        return 40_000
    if ym <= 202105:
        return 75_000
    if ym <= 202306:
        return 139_000
    return 140_000


NON_IDENTIFICATA = "Impresa non identificata nella fonte"


def _impresa(db: sqlite3.Connection, nome: str | None, cfs: str | None) -> str:
    """Nome da mostrare per un CIG (nomi separati da \\x1f): il primo in ordine alfabetico con il numero
    degli altri aggiudicatari con nome, altrimenti l'etichetta della
    persona fisica, altrimenti il segnaposto (ANAC scrive "IMPRESA INESISTENTE" o nessun nome)."""
    nomi = sorted(set(filter(None, (nome or "").split("\x1f"))))
    if len(nomi) > 1:
        altre = len(nomi) - 1
        return f"{nomi[0]} e un'altra impresa" if altre == 1 else f"{nomi[0]} e altre {altre} imprese"
    if nomi:
        return nomi[0]
    return next((k for k in (base.tipo_persona(db, x) for x in (cfs or "").split()) if k), NON_IDENTIFICATA)


def build(db: sqlite3.Connection) -> None:
    base.build_nomi(db)
    # Le persone fisiche (tabella pf di build_nomi) restano nei conteggi senza nome.
    db.create_function("soglia", 4, lambda n, a, m, s: soglia(n, int(a or 0), int(m or 0), s), deterministic=True)
    ruoli = " and ".join(f"upper(w.ruolo) not like '{r}'" for r in base.RUOLI_NON_VINCITORI)
    db.executescript(f"""
    drop table if exists ad;
    create table ad as
    select c.cig, c.anno, c.mese, case when c.importo < {IMPORTO_MASSIMO} then c.importo end importo,
      c.importo importo_dichiarato, c.natura, c.cpv3, c.sa_cf, c.sa_nome, c.tipo, c.soglia,
      case when c.tipo = 'diretto' and c.soglia is not null and c.importo >= c.soglia
        and c.importo < {IMPORTO_MASSIMO} then 1 else 0 end sopra_soglia,
      upper(trim(w.codice_fiscale)) wcf
    from (
      select cig, cast(anno_pubblicazione as int) anno, cast(mese_pubblicazione as int) mese,
        cast(replace(nullif(trim(importo_lotto), ''), ',', '.') as real) importo,
        upper(oggetto_principale_contratto) natura, substr(coalesce(cod_cpv, ''), 1, 3) cpv3,
        cf_amministrazione_appaltante sa_cf, denominazione_amministrazione_appaltante sa_nome,
        case when tipo_scelta_contraente = 'AFFIDAMENTO DIRETTO' then 'diretto' else 'negoziata' end tipo,
        soglia(upper(oggetto_principale_contratto), anno_pubblicazione, mese_pubblicazione, settore) soglia
      from (select *, row_number() over (partition by cig order by src desc) rn from cig)
      where rn = 1
        and cast(anno_pubblicazione as int) between {min(ANNI)} and {max(ANNI)}
        and tipo_scelta_contraente in ('AFFIDAMENTO DIRETTO', 'PROCEDURA NEGOZIATA SENZA PREVIA PUBBLICAZIONE')
        and coalesce(cig_accordo_quadro, '') = ''
        and upper(coalesce(modalita_realizzazione, '')) not like '%ACCORDO QUADRO%'
        and upper(coalesce(modalita_realizzazione, '')) not like '%CONVENZIONE%'
        and coalesce(DATA_CANCELLAZIONE, '') = '' and upper(coalesce(stato, '')) <> 'CANCELLATO'
    ) c
    join win w on w.cig = c.cig
    where trim(w.codice_fiscale) <> '' and {ruoli}
    group by c.cig, upper(trim(w.codice_fiscale));
    create index if not exists iad1 on ad(wcf);
    create index if not exists iad2 on ad(sa_cf, wcf);
    """)


def _sa_nomi(db) -> dict:
    return dict(db.execute("""
      select sa_cf, sa_nome from (
        select sa_cf, sa_nome, row_number() over (partition by sa_cf order by count(*) desc, sa_nome) rn
        from ad group by sa_cf, sa_nome) where rn = 1"""))


def _euro(v):
    return round(v or 0)


def aggregate(db: sqlite3.Connection, *, min_coppia: int = 10, top: int = 50) -> list[dict]:
    R = base._riga
    righe: list[dict] = []

    def riga(*a, **k):
        r = R(*a, **k)
        r["fonte_id"] = FONTE_ID
        righe.append(r)

    # 1. Andamento per anno.
    for anno in ANNI:
        p = str(anno)
        d_tutti, d40, v40, neg40, sopra, vsopra, dubbi = db.execute(f"""
          select coalesce(sum(tipo = 'diretto'), 0), coalesce(sum(tipo = 'diretto' and importo >= 40000), 0),
            sum(case when tipo = 'diretto' and importo >= 40000 then importo end),
            coalesce(sum(tipo = 'negoziata' and importo >= 40000), 0),
            coalesce(sum(sopra_soglia), 0), sum(case when sopra_soglia = 1 then importo end),
            coalesce(sum(dichiarato >= {IMPORTO_MASSIMO}), 0)
          from (select cig, max(tipo) tipo, max(importo) importo, max(importo_dichiarato) dichiarato,
                  max(sopra_soglia) sopra_soglia from ad where anno = ? group by cig)""",
            (anno,)).fetchone()
        riga("diretti", p, "diretti_anno", TUTTE, "", d_tutti, "CIG")
        riga("diretti_da_40000", p, "diretti_anno", TUTTE, "", d40, "CIG")
        riga("valore_diretti_da_40000", p, "diretti_anno", TUTTE, "", _euro(v40), "euro", d40)
        riga("negoziate_senza_bando_da_40000", p, "diretti_anno", TUTTE, "", neg40, "CIG")
        riga("sopra_soglia", p, "diretti_anno", TUTTE, "", sopra, "CIG", d_tutti)
        riga("valore_sopra_soglia", p, "diretti_anno", TUTTE, "", _euro(vsopra), "euro", sopra)
        riga("importo_da_verificare", p, "diretti_anno", TUTTE, "", dubbi, "CIG")

    # 2. Classifiche di imprese (affidamenti diretti da 40.000 euro).
    filtri = {
        "diretti_impresa": "cpv3 not like '33%' and cpv3 not like '09%' and cpv3 not like '65%'",
        "diretti_impresa_energia": "(cpv3 like '09%' or cpv3 like '65%')",
        "diretti_impresa_sanita": "cpv3 like '33%'",
    }
    for dim, filtro in filtri.items():
        dati = db.execute(f"""
          select nm.nome, count(distinct cig) n, sum(importo) v, count(distinct sa_cf) nsa, min(anno), max(anno)
          from ad join nm on nm.cf = ad.wcf
          where tipo = 'diretto' and importo >= 40000 and {filtro}
          group by ad.wcf having n >= ? order by n desc, v desc, nm.nome limit ?""", (min_coppia, top)).fetchall()
        for (nome,), (_, n, v, nsa, a0, a1) in zip(base._disambigua([(r[0],) for r in dati]), dati):
            riga("affidamenti", PERIODO, dim, nome, "", n, "CIG", nota=f"Affidamenti tra il {a0} e il {a1}.")
            riga("valore", PERIODO, dim, nome, "", _euro(v), "euro", n)
            riga("stazioni_distinte", PERIODO, dim, nome, "", nsa, "stazioni appaltanti", n)

    # 3. Coppie stazione-impresa, separate per famiglia.
    sa_nomi = _sa_nomi(db)
    for dim, tipo in (("diretti_coppia", "diretto"), ("negoziata_coppia", "negoziata")):
        dati = db.execute(f"""
          select sa_cf, nm.nome, count(distinct cig) n, sum(importo) v, count(distinct anno) anni, min(anno), max(anno)
          from ad join nm on nm.cf = ad.wcf
          where tipo = ? and importo >= 40000 and cpv3 not like '33%' and cpv3 not like '09%' and cpv3 not like '65%'
          group by sa_cf, ad.wcf having n >= ? order by n desc, v desc limit ?""", (tipo, min_coppia, top)).fetchall()
        chiavi = base._disambigua([(sa_nomi[r[0]], r[1]) for r in dati])
        for (sa, impresa), (_, _, n, v, anni, a0, a1) in zip(chiavi, dati):
            riga("affidamenti", PERIODO, dim, sa, impresa, n, "CIG", nota=f"Affidamenti tra il {a0} e il {a1}.")
            riga("valore", PERIODO, dim, sa, impresa, _euro(v), "euro", n)
            riga("anni_distinti", PERIODO, dim, sa, impresa, anni, "anni", n)

    # 4. Sopra soglia: stazioni con più casi e record più grandi.
    dati = db.execute("""
      select sa_cf, count(distinct cig) n, sum(importo) v from ad where sopra_soglia = 1
      group by sa_cf order by n desc, v desc limit ?""", (top,)).fetchall()
    for (sa,), (_, n, v) in zip(base._disambigua([(sa_nomi[r[0]],) for r in dati]), dati):
        riga("affidamenti", PERIODO, "diretti_sopra_soglia_stazione", sa, "", n, "CIG")
        riga("valore", PERIODO, "diretti_sopra_soglia_stazione", sa, "", _euro(v), "euro", n)
    dati = db.execute("""
      select ad.cig, sa_cf, group_concat(nm.nome, char(31)), max(importo), max(soglia), max(natura), max(anno), max(mese),
        group_concat(wcf, ' ')
      from ad left join nm on nm.cf = ad.wcf
      where sopra_soglia = 1 group by ad.cig order by max(importo) desc, ad.cig limit ?""", (top,)).fetchall()
    for c, sa_cf, impresa, imp, sg, natura, anno, mese, cfs in dati:
        nota = f"{natura.capitalize()}, {mese:02d}/{anno}, soglia {int(sg):,} euro.".replace(",", ".")
        riga("importo", PERIODO, "diretti_sopra_soglia_record", c,
             f"{sa_nomi[sa_cf]} | {_impresa(db, impresa, cfs)}", _euro(imp), "euro", nota=nota)

    # 4b. Importi da verificare: tutti, con il riscontro della partita IVA.
    dati = db.execute(f"""
      select cig, sa_cf, max(importo_dichiarato), max(natura), max(tipo), max(anno), max(mese),
        group_concat(wcf, ' '), group_concat(nm.nome, char(31))
      from ad left join nm on nm.cf = ad.wcf
      where importo_dichiarato >= {IMPORTO_MASSIMO}
      group by cig order by max(importo_dichiarato) desc, cig""").fetchall()
    for c, sa_cf, imp, natura, tipo, anno, mese, cfs, impresa in dati:
        famiglia = "affidamento diretto" if tipo == "diretto" else "procedura negoziata senza bando"
        nota = f"{natura.capitalize()}, {mese:02d}/{anno}, {famiglia}."
        if f"{int(imp):011d}" in (cfs or "").split():
            nota += " L'importo coincide con la partita IVA dell'impresa."
        riga("importo", PERIODO, "diretti_importo_da_verificare", c, f"{sa_nomi[sa_cf]} | {_impresa(db, impresa, cfs)}",
             _euro(imp), "euro", nota=nota)

    # 5. Frazionamento (2024-2025).
    db.execute("drop table if exists fr")
    db.execute(f"""
      create table fr as
      select sa_cf, wcf, cpv3, anno, mese, count(distinct cig) n, sum(importo) tot, max(soglia) soglia
      from ad where tipo = 'diretto' and soglia is not null and importo < soglia and cpv3 <> ''
        and anno in ({', '.join(map(str, ANNI_FRAZIONAMENTO))})
      group by sa_cf, wcf, cpv3, anno, mese, natura
      having n >= 2 and tot >= max(soglia)""")
    periodo_fr = f"{ANNI_FRAZIONAMENTO[0]}-{ANNI_FRAZIONAMENTO[-1]}"
    g, n, tot = db.execute("select count(*), coalesce(sum(n), 0), sum(tot) from fr").fetchone()
    riga("gruppi", periodo_fr, "diretti_frazionamento", TUTTE, "", g, "gruppi")
    riga("affidamenti", periodo_fr, "diretti_frazionamento", TUTTE, "", n, "CIG", g)
    riga("valore", periodo_fr, "diretti_frazionamento", TUTTE, "", _euro(tot), "euro", n)
    dati = db.execute("""
      select sa_cf, count(*) g, sum(n) n, sum(tot) v from fr group by sa_cf order by g desc, v desc limit ?""", (top,)).fetchall()
    for (sa,), (_, gg, nn, v) in zip(base._disambigua([(sa_nomi[r[0]],) for r in dati]), dati):
        riga("gruppi", periodo_fr, "diretti_frazionamento_stazione", sa, "", gg, "gruppi")
        riga("affidamenti", periodo_fr, "diretti_frazionamento_stazione", sa, "", nn, "CIG", gg)
        riga("valore", periodo_fr, "diretti_frazionamento_stazione", sa, "", _euro(v), "euro", nn)
    dati = db.execute("""
      select fr.sa_cf, nm.nome, count(*) g, sum(n) n, sum(tot) v from fr join nm on nm.cf = fr.wcf
      group by fr.sa_cf, fr.wcf order by g desc, v desc limit ?""", (top,)).fetchall()
    for (sa, impresa), (_, _, gg, nn, v) in zip(base._disambigua([(sa_nomi[r[0]], r[1]) for r in dati]), dati):
        riga("gruppi", periodo_fr, "diretti_frazionamento_coppia", sa, impresa, gg, "gruppi")
        riga("affidamenti", periodo_fr, "diretti_frazionamento_coppia", sa, impresa, nn, "CIG", gg)
        riga("valore", periodo_fr, "diretti_frazionamento_coppia", sa, impresa, _euro(v), "euro", nn)

    # 6. Distribuzione vicino alla soglia (da luglio 2023, una sola soglia per famiglia).
    for etichetta, nature, centro in (("Servizi e forniture", ("SERVIZI", "FORNITURE"), 140_000), ("Lavori", ("LAVORI",), SOGLIA_LAVORI)):
        conteggi = dict(db.execute(f"""
          select cast(importo / 1000 as int), count(distinct cig) from ad
          where tipo = 'diretto' and soglia is not null and anno * 100 + mese >= 202307
            and natura in ({', '.join("'" + x + "'" for x in nature)})
            and importo >= ? and importo < ? group by 1""", (centro - 20_000, centro + 20_000)))
        for k in range((centro - 20_000) // 1000, (centro + 20_000) // 1000):
            categoria = f"{k * 1000:,}-{k * 1000 + 999:,} €".replace(",", ".")
            riga("affidamenti", "2023-2025", "diretti_vicino_soglia", categoria, etichetta, conteggi.get(k, 0), "CIG")
    return righe


def main(argv=None) -> None:
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--db", type=Path, required=True); ap.add_argument("--out", type=Path, required=True)
    ap.add_argument("--sql", type=Path, required=True); ap.add_argument("--fonte", type=Path, required=True)
    ap.add_argument("--min-coppia", type=int, default=10); ap.add_argument("--top", type=int, default=50)
    a = ap.parse_args(argv)
    db = base.open_db(a.db)
    build(db)
    righe = aggregate(db, min_coppia=a.min_coppia, top=a.top)
    base.check_privacy(righe)
    a.out.write_text(json.dumps(righe, ensure_ascii=False, indent=1), encoding="utf-8")
    fonte = json.loads(a.fonte.read_text(encoding="utf-8"))
    n = base.write_sql(righe, fonte, a.sql, fonte_id=FONTE_ID)
    print(json.dumps({"righe": len(righe), "statement": n}))


if __name__ == "__main__":
    main()
