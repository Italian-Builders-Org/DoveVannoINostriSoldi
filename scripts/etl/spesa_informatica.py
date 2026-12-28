#!/usr/bin/env python3
"""Spesa informatica degli enti pubblici e subappalti, 2019-2025.

Due fonti con compiti diversi:
  - SIOPE (pagamenti usciti di cassa) dice quanto si spende e per che cosa. I Ministeri usano
    codici propri e dal 2025 non ci sono più; INPS, INAIL e agenzie fiscali non ci sono mai:
    restano fuori. I codici che mescolano l'informatica con altro (telefonia sanitaria,
    cancelleria, "altre licenze") sono esclusi.
  - ANAC (BDNCP, CIG da 40.000 euro) dice come si compra, da chi e con quanti subappalti. I suoi
    importi non sono sommati nel 2024-2025: molti contratti riportano il tetto dell'accordo
    quadro, qualcuno la partita IVA del fornitore. I due casi sono contati e pubblicati.

Regole coperte da tests/etl/test_spesa_informatica.py. Persone fisiche e ditte individuali
entrano nei conteggi e non sono mai nominate.

Uso: python3 spesa_informatica.py --siope DIR --anac DIR --out FILE [--righe DIR]
"""
from __future__ import annotations

import argparse
import csv
import gzip
import io
import json
import re
import statistics
import sys
import zipfile
from collections import Counter, defaultdict
from multiprocessing import Pool
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import anac_offerta_unica as anac  # noqa: E402

ANNI = tuple(range(2019, 2026))
ANNI_SIOPE = (*ANNI, 2026)
SOGLIA = 40_000
# Dal 2024 i subappalti arrivano da una piattaforma nuova e quasi non compaiono più nei dati.
ANNI_SUB = tuple(range(2019, 2024))
MIN_LAVORI_ENTE = 100

CATEGORIE = {
    "software": ("Sviluppo, manutenzione e assistenza software", {"1.03.02.19.001", "2.02.03.02.001"}, {"3212"}),
    "gestione": ("Gestione dei sistemi, sicurezza e assistenza agli utenti", {f"1.03.02.19.{n:03}" for n in (2, 3, 5, 6, 7, 8, 9)}, set()),
    "licenze": ("Licenze e programmi comprati", {"1.03.02.07.006", "2.02.03.02.002", "2.02.06.01.001"}, {"5205"}),
    "apparati": ("Computer, server e apparati", {"1.03.01.02.006", "1.03.02.07.004", *(f"2.02.01.07.{n:03}" for n in (1, 2, 3, 4, 5, 999))}, set()),
    "consulenza": ("Consulenza informatica", {"1.03.02.19.010"}, set()),
    "reti": ("Reti e trasmissione dati", {"1.03.02.19.004"}, set()),
    "altro": ("Altri servizi informatici", {"1.03.02.19.011", "1.03.02.19.999"}, set()),
}
_FIN = {c: k for k, (_, fin, _) in CATEGORIE.items() for c in fin}
_SAN = {c: k for k, (_, _, san) in CATEGORIE.items() for c in san}
GRUPPI = {"regioni": "Regioni e Province autonome", "sanita": "Sanità", "comuni": "Comuni, Province e unioni",
          "universita": "Università e ricerca", "altri": "Altri enti"}
TIPI = {"software": "Sviluppo e manutenzione software", "licenze": "Licenze e programmi", "apparati": "Computer e apparati",
        "reti": "Reti e connessioni", "gestione": "Gestione dei sistemi e dei dati", "consulenza": "Consulenza", "generico": "Servizi informatici senza dettaglio"}
CANALI = {"adesione": "Accordi quadro e convenzioni", "diretto": "Affidamento diretto", "negoziata": "Negoziata senza bando",
          "gara": "Gara", "inhouse": "Società interne alla PA"}
# Stessa impresa registrata sia con il codice fiscale sia con la partita IVA.
STESSA_IMPRESA = {"02066400405": "06188330150", "05724831002": "00967720285", "08539010010": "93026890017",
                  "10914660153": "01442240030", "03189950961": "01603630599"}
CLOUD = re.compile(r"\b(CLOUD|SAAS|IAAS|PAAS|POLO STRATEGICO|PSN|AZURE|AWS)\b|SOFTWARE AS A SERVICE")
ESITI_NEGATIVI = ("ANNULLAT", "DESERTA", "SENZA ESITO", "NON AGGIUD", "NON È")
QUADRI = ("ACCORDO QUADRO", "CONVENZIONE", "ACCORDO QUADRO/CONVENZIONE")
CPV_ICT = ("48", "72", "302", "324", "50312", "5032", "516")
PSN = "9066973ECE"


# ── Pagamenti ────────────────────────────────────────────────────────────────
def categoria(codice: str, comparto: str) -> str | None:
    if comparto == "STA":
        return None
    return _SAN.get(codice) if comparto in ("SAN", "VSN", "SP2") and "." not in codice else _FIN.get(codice)


def gruppo(comparto: str, sotto: str) -> str:
    if comparto in ("SAN", "VSN", "SP2") or sotto == "REG_GEST_SAN":
        return "sanita"
    return {"REG": "regioni", "PRO": "comuni", "MON": "comuni", "UNI": "universita", "RIC": "universita"}.get(comparto, "altri")


def presenti_sempre(totali: dict, anni) -> set:
    return {e for e, t in totali.items() if all(t.get(y) for y in anni)}


def assenti(totali: dict, anno: int) -> set:
    """Enti che hanno pagato l'anno prima e l'anno dopo, ma non hanno un solo pagamento quell'anno."""
    return {e for e, t in totali.items() if t.get(anno - 1) and t.get(anno + 1) and not t.get(anno)}


def _leggi_siope(args):
    path, anno, stato = args
    voci, tot, mesi = Counter(), Counter(), set()
    codici = set(_FIN) | set(_SAN)
    with zipfile.ZipFile(path) as z:
        for linea in io.TextIOWrapper(z.open(z.namelist()[0]), "latin-1"):
            c = linea.split('"')
            if len(c) < 10 or c[1] in stato:
                continue
            v = int(c[9])
            tot[c[1]] += v
            if c[7] in codici:
                voci[c[1], c[7]] += v
                mesi.add(c[5])
    return anno, dict(voci), dict(tot), sorted(mesi)


def _anagrafe(dir_: Path, nome: str):
    path = next(dir_.glob(f"**/{nome}.*.csv"))
    with open(path, encoding="latin-1") as f:
        return list(csv.reader(f))


def pagamenti(dir_: Path):
    comparto = {r[0]: r[2] for r in _anagrafe(dir_, "ANAG_SOTTOCOMPARTI")}
    enti = {r[0]: r for r in _anagrafe(dir_, "ANAG_ENTI_SIOPE")}
    stato = frozenset(e for e, r in enti.items() if comparto[r[8]] == "STA")
    with Pool(4) as p:
        letti = p.map(_leggi_siope, [(next(dir_.glob(f"**/SIOPE_USCITE.{y}.zip")), y, stato) for y in ANNI_SIOPE], chunksize=1)
    righe, ignoti = Counter(), 0
    totali = defaultdict(dict)
    mesi = {}
    for anno, voci, tot, m in letti:
        mesi[anno] = m
        for e, v in tot.items():
            totali[e][anno] = v
        for (e, codice), v in voci.items():
            if e not in enti:
                ignoti += v
                continue
            cat = categoria(codice, comparto[enti[e][8]])
            if cat:
                righe[e, anno, cat] += v
    info = {e: dict(nome=enti[e][4], cf=enti[e][3], gruppo=gruppo(comparto[enti[e][8]], enti[e][8]),
                    comune=enti[e][8] == "COMUNE") for e in totali if e in enti}
    return righe, totali, info, mesi, ignoti


def riassunto_pagamenti(righe, totali, info, ignoti, top=40):
    eu = lambda c: round(c / 100)  # noqa: E731
    cat, gru, per_ente, anno = Counter(), Counter(), defaultdict(Counter), Counter()
    for (e, y, c), v in righe.items():
        cat[c, y] += v
        gru[info[e]["gruppo"], y] += v
        per_ente[e][y] += v
        anno[y] += v
    stabili = presenti_sempre(totali, ANNI) & set(info)
    tutti = {y: sum(t.get(y, 0) for t in totali.values()) for y in ANNI_SIOPE}
    grandi = sorted(per_ente, key=lambda e: -per_ente[e][2025])[:top]
    comuni = sorted((e for e in per_ente if info[e]["comune"]), key=lambda e: -per_ente[e][2025])[:20]
    riga = lambda e: dict(nome=info[e]["nome"], gruppo=info[e]["gruppo"], euro=[eu(per_ente[e][y]) for y in ANNI_SIOPE],  # noqa: E731
                          pagamenti=[eu(totali[e].get(y, 0)) for y in ANNI_SIOPE])
    buco = assenti(totali, 2023)
    return dict(
        anni=list(ANNI_SIOPE), totale=[eu(anno[y]) for y in ANNI_SIOPE], pagamentiTotali=[eu(tutti[y]) for y in ANNI_SIOPE],
        enti=[sum(1 for e in per_ente if per_ente[e][y]) for y in ANNI_SIOPE],
        categorie=[dict(id=k, nome=n, codici=sorted(f | s), euro=[eu(cat[k, y]) for y in ANNI_SIOPE]) for k, (n, f, s) in CATEGORIE.items()],
        gruppi=[dict(id=k, nome=n, euro=[eu(gru[k, y]) for y in ANNI_SIOPE]) for k, n in GRUPPI.items()],
        sempre=dict(enti=len(stabili), euro=[eu(sum(per_ente[e][y] for e in stabili if e in per_ente)) for y in ANNI_SIOPE]),
        assenti2023=dict(enti=len(buco), euro2022=eu(sum(per_ente[e][2022] for e in buco if e in per_ente)), euro2024=eu(sum(per_ente[e][2024] for e in buco if e in per_ente))),
        nonAttribuiti=eu(ignoti), maggiori=[riga(e) for e in grandi], comuni=[riga(e) for e in comuni])


# ── Contratti ────────────────────────────────────────────────────────────────
def tipo_cpv(cpv: str) -> str | None:
    c = cpv[:8]
    if c.startswith("30125") or not c.startswith(CPV_ICT):
        return None
    if c.startswith(("48", "72268")):
        return "licenze"
    if c.startswith(("7222", "72266", "72246", "721", "7291")):
        return "consulenza"
    if c.startswith(("7221", "7223", "7224", "7226", "7242")):
        return "software"
    if c.startswith(("302", "503", "516")):
        return "apparati"
    if c.startswith(("324", "724", "727")):
        return "reti"
    if c.startswith(("723", "725", "726", "7225", "729")):
        return "gestione"
    return "generico"


def canale(r: dict) -> str:
    t = r["tipo"]
    if "IN HOUSE" in t or "RAGGRUPPATE" in t:
        return "inhouse"
    if "DISCENDENTE" in r["modalita"] or "ADESIONE" in t:
        return "adesione"
    if t.startswith(("AFFIDAMENTO DIRETTO", "AFFIDAMENTO IN ECONOMIA")):
        return "diretto"
    return "negoziata" if "SENZA PREVIA" in t else "gara"


def cloud(testo: str) -> bool:
    return bool(CLOUD.search(testo.upper()))


def perimetro(righe: list[dict], negativi: set) -> list[dict]:
    """Un CIG una volta sola; fuori gli accordi quadro, che sono tetti e non acquisti."""
    madri = {r["aq"] for r in righe if r["aq"]}
    visti = {}
    for r in righe:
        if r["modalita"] in QUADRI or r["cig"] in madri or r["cig"] in negativi or r["valore"] < SOGLIA:
            continue
        visti[r["cig"]] = r
    return list(visti.values())


def _cifra_controllo(s: str) -> bool:
    tot = sum((lambda d: d if i % 2 == 0 else d * 2 - 9 * (d > 4))(int(c)) for i, c in enumerate(s[:10]))
    return (10 - tot % 10) % 10 == int(s[10])


def importo_partita_iva(valore: float, codici: set) -> str | None:
    """L'importo, completato con gli zeri iniziali, è la partita IVA di chi ha vinto."""
    if valore < 100_000_000 or valore != int(valore):
        return None
    s = str(int(valore)).zfill(11)
    return s if len(s) == 11 and s in codici and _cifra_controllo(s) else None


def tetti_copiati(righe: list[dict], tetti: dict) -> dict:
    """Contratti derivati registrati con il valore dell'intero accordo, o con lo stesso valore
    ripetuto fino a superarlo. Sotto il milione il confronto non prova nulla."""
    uguali = Counter((r["aq"], round(r["valore"])) for r in righe if r["aq"])
    out = {}
    for r in righe:
        tetto = tetti.get(r["aq"])
        if not tetto or r["valore"] < 1_000_000:
            continue
        n = uguali[r["aq"], round(r["valore"])]
        if r["valore"] >= .99 * tetto:
            out[r["cig"]] = "tetto"
        elif n > 1 and n * r["valore"] > tetto:
            out[r["cig"]] = "ripetuto"
    return out


def impresa(cf: str) -> str:
    return STESSA_IMPRESA.get(cf, cf)


def nome_impresa(cf: str, nome: str, tipo: str) -> str | None:
    nome = " ".join((nome or "").split())
    if (not re.fullmatch(r"\d{11}", cf) or not nome or "INESISTENTE" in nome.upper() or anac.ditta_dal_nome(nome) or anac.titolo_persona(nome)
            or anac.sembra_codice(nome) or (tipo or "").upper() in (*anac.TIPI_DITTA, *anac.TIPI_PROFESSIONISTA)):
        return None
    return nome


# ── Subappalti ───────────────────────────────────────────────────────────────
def fascia(v: float) -> str:
    return next(n for lim, n in ((150e3, "40-150 mila"), (1e6, "150 mila-1 milione"), (5e6, "1-5 milioni"), (float("inf"), "oltre 5 milioni")) if v < lim)


def quote(base, con_sub: set, chiave) -> dict:
    n, s = Counter(), Counter()
    for t in base:
        k = chiave(t)
        n[k] += 1
        s[k] += t[0] in con_sub
    return {k: (n[k], s[k]) for k in n}


# ── Lettura ANAC ─────────────────────────────────────────────────────────────
def _righe_zip(path: Path, colonne):
    csv.field_size_limit(10**9)
    with zipfile.ZipFile(path) as z:
        for m in z.namelist():
            if not m.lower().endswith(".csv"):
                continue
            rd = csv.reader(io.TextIOWrapper(z.open(m), "utf8", errors="replace", newline=""), delimiter=";")
            testa = next(rd)
            i = [testa.index(c) for c in colonne]
            for r in rd:
                if len(r) == len(testa):
                    yield [r[j].strip() for j in i]


COL_CIG = ("cig", "cig_accordo_quadro", "anno_pubblicazione", "importo_lotto", "oggetto_principale_contratto", "cod_cpv", "cf_amministrazione_appaltante",
           "denominazione_amministrazione_appaltante", "modalita_realizzazione", "tipo_scelta_contraente", "oggetto_gara", "oggetto_lotto",
           "FLAG_PNRR_PNC", "stato", "DATA_CANCELLAZIONE", "ESITO")


def _leggi_mese(path):
    ict, tutti = [], []
    for r in _righe_zip(path, COL_CIG):
        try:
            v = float(r[3].replace(",", "."))
        except ValueError:
            continue
        if v < SOGLIA or r[14] or r[13].upper() == "CANCELLATO":
            continue
        tutti.append((r[0], int(r[2]), v, r[4], r[5][:2], r[6], r[7], r[8] in QUADRI))
        if tipo_cpv(r[5]) and not r[15].upper().startswith(ESITI_NEGATIVI):
            ict.append(dict(cig=r[0], aq=r[1], anno=int(r[2]), valore=v, natura=r[4], cpv=r[5], sa_cf=r[6], sa=r[7], modalita=r[8], tipo=r[9],
                            testo=f"{r[11]} {r[10]}" if r[10] != r[11] else r[11], pnrr=r[12]))
    return ict, tutti


def _leggi_altro(args):
    path, colonne = args
    return list(_righe_zip(path, colonne))


def contratti(dir_: Path):
    altri = [("subappalti_csv.zip", ("cig",)), ("aggiudicazioni_csv.zip", ("cig", "esito", "importo_aggiudicazione")),
             ("aggiudicatari_csv.zip", ("cig", "ruolo", "codice_fiscale", "denominazione", "tipo_soggetto"))]
    with Pool(4) as p:
        lenti = [p.apply_async(_leggi_altro, ((dir_ / n, c),)) for n, c in altri]
        ict, tutti = [], {}
        for a, b in p.imap(_leggi_mese, sorted(dir_.glob("cig_csv_*.zip"))):
            ict += a
            tutti.update((t[0], t) for t in b)
        sub, agg, win = (x.get() for x in lenti)
    return ict, tutti, {r[0] for r in sub}, agg, win


def riassunto_contratti(ict, tutti, con_sub, agg, win, top=25):
    aggiudicati = {c for c, esito, _ in agg if esito.startswith("AGGIUDICATA")}
    negativi = {c for c, esito, _ in agg if esito.upper().startswith(ESITI_NEGATIVI)} - aggiudicati
    base = perimetro(ict, negativi)
    tetti = {c: t[2] for c, t in tutti.items()}
    copiati = tetti_copiati(base, tetti)

    vincitori, nomi, tipi = defaultdict(set), defaultdict(Counter), defaultdict(Counter)
    quali = {r["cig"] for r in base}
    grossi = {c for c, t in tutti.items() if t[2] >= 1e8}
    for cig, ruolo, cf, nome, tipo in win:
        cf = cf.upper()
        if cig in quali or cig in grossi:
            if "AUSILIARI" not in ruolo.upper():
                vincitori[cig].add(cf)
            nomi[cf][nome] += 1
            tipi[cf][tipo] += 1

    def nome(cf):
        return nome_impresa(cf, nomi[cf].most_common(1)[0][0], tipi[cf].most_common(1)[0][0]) if nomi[cf] else None

    iva = []
    for cig in sorted(grossi):
        t = tutti[cig]
        p = importo_partita_iva(t[2], vincitori[cig])
        if p:
            iva.append(dict(cig=cig, anno=t[1], ente=t[6], impresa=nome(p), partitaIva=p if nome(p) else None, euro=int(t[2]) if nome(p) else None))
    totale_iva = sum(int(tutti[r["cig"]][2]) for r in iva)
    iva.sort(key=lambda r: -(r["euro"] or 0))
    errati = set(copiati) | {r["cig"] for r in iva}

    conta = lambda f: [Counter(f(r) for r in base if r["anno"] == y) for y in ANNI]  # noqa: E731
    per_canale, per_tipo = conta(canale), conta(lambda r: tipo_cpv(r["cpv"]))
    sani = [r for r in base if r["anno"] in ANNI_SUB and r["cig"] not in errati and not r["sa"].startswith("CONSIP")]
    valore = Counter()
    for r in sani:
        valore[canale(r)] += r["valore"]
    imprese, clienti = defaultdict(set), defaultdict(set)
    con_vincitore, gruppi = Counter(), Counter()
    for r in base:
        v = {impresa(c) for c in vincitori[r["cig"]]}
        if v:
            con_vincitore[r["anno"]] += 1
            gruppi[r["anno"]] += len(v) > 1
        for c in v:
            imprese[c].add(r["cig"])
            clienti[c].add(r["sa_cf"])
    ordine = [c for c in sorted(imprese, key=lambda c: (-len(imprese[c]), c)) if nome(c)]
    anno_di = {r["cig"]: r["anno"] for r in base}
    compra, compra_nome = Counter(r["sa_cf"] for r in base), {r["sa_cf"]: r["sa"] for r in base}
    primi10 = set().union(*(imprese[c] for c in ordine[:10]))
    esempi = sorted((r for r in base if r["cig"] in copiati), key=lambda r: -r["valore"])

    lavori_base = [(c, t[1], t[2], t[3], t[4], t[5], t[6]) for c, t in tutti.items() if c in aggiudicati and not t[7]]
    storico = [t for t in lavori_base if t[1] in ANNI_SUB]
    lav = [t for t in storico if t[3] == "LAVORI"]
    ente_nome = {t[5]: t[6] for t in lav}
    righe_q = lambda d: [dict(voce=k, contratti=n, conSubappalto=s) for k, (n, s) in sorted(d.items(), key=lambda x: str(x[0]))]  # noqa: E731
    enti_q = quote(lav, con_sub, lambda t: t[5])
    enti_l = sorted((dict(ente=ente_nome[k], contratti=n, conSubappalto=s) for k, (n, s) in enti_q.items() if n >= MIN_LAVORI_ENTE),
                    key=lambda r: (-r["contratti"], r["ente"]))
    settori = quote(storico, con_sub, lambda t: t[4])

    out = dict(
        contratti=dict(
            anni=list(ANNI), totale=[sum(c.values()) for c in per_canale],
            canali=[dict(id=k, nome=n, contratti=[c[k] for c in per_canale], euro2019_2023=round(valore[k])) for k, n in CANALI.items()],
            tipi=[dict(id=k, nome=n, contratti=[c[k] for c in per_tipo]) for k, n in TIPI.items()],
            cloud=[sum(cloud(r["testo"]) for r in base if r["anno"] == y) for y in ANNI],
            poloStrategico=dict(contratti=[sum(r["aq"] == PSN for r in base if r["anno"] == y) for y in ANNI], enti=len({r["sa_cf"] for r in base if r["aq"] == PSN})),
            pnrr=[None if y < 2023 else sum(r["pnrr"] == "1" for r in base if r["anno"] == y) for y in ANNI],
            conVincitore=[con_vincitore[y] for y in ANNI], raggruppamenti=[gruppi[y] for y in ANNI],
            mediana=[round(statistics.median(r["valore"] for r in base if r["anno"] == y)) for y in ANNI]),
        imprese=dict(totale=len(imprese), quotaPrime10=dict(contratti=len(primi10), su=sum(con_vincitore.values())),
                     elenco=[dict(nome=nome(c), contratti=len(imprese[c]), enti=len(clienti[c]), perAnno=[sum(anno_di[x] == y for x in imprese[c]) for y in ANNI]) for c in ordine[:top]]),
        compratori=[dict(nome=compra_nome[c], contratti=n) for c, n in compra.most_common(top)],
        importi=dict(
            partitaIva=dict(contratti=len(iva), euro=totale_iva, elenco=iva),
            tettoCopiato=dict(contratti=[sum(r["anno"] == y for r in esempi) for y in ANNI], euro=[round(sum(r["valore"] for r in esempi if r["anno"] == y)) for y in ANNI],
                              esempi=[dict(cig=r["cig"], anno=r["anno"], ente=r["sa"], oggetto=r["testo"][:160], euro=round(r["valore"]), accordo=r["aq"],
                                           tettoAccordo=round(tetti[r["aq"]]), motivo=copiati[r["cig"]]) for r in esempi[:40]])),
        subappalti=dict(
            anni=list(ANNI), perAnno=[dict(anno=a, natura=b, contratti=n, conSubappalto=s) for (a, b), (n, s) in sorted(quote(lavori_base, con_sub, lambda t: (t[1], t[3])).items()) if b],
            periodo=[ANNI_SUB[0], ANNI_SUB[-1]], settori=[dict(cpv=k, contratti=n, conSubappalto=s) for k, (n, s) in sorted(settori.items(), key=lambda x: -x[1][0]) if n >= 1000],
            fasceLavori=righe_q(quote(lav, con_sub, lambda t: fascia(t[2]))),
            fasceInformatica=righe_q(quote([t for t in storico if t[0] in quali], con_sub, lambda t: fascia(t[2]))),
            informatica=dict(zip(("contratti", "conSubappalto"), quote([t for t in storico if t[0] in quali], con_sub, lambda t: 0)[0])),
            minimoEnte=MIN_LAVORI_ENTE, enti=enti_l))
    dettaglio = [(r["cig"], r["anno"], r["sa_cf"], r["sa"], r["cpv"], tipo_cpv(r["cpv"]), canale(r), r["valore"], r["pnrr"] or None, cloud(r["testo"]),
                  r["aq"] or None, copiati.get(r["cig"]) or ("partita_iva" if r["cig"] in errati else None), len({impresa(c) for c in vincitori[r["cig"]]}),
                  r["cig"] in con_sub) for r in base]
    elenco = [(c, nome(c), len(imprese[c]), len(clienti[c]), *(sum(anno_di[x] == y for x in imprese[c]) for y in ANNI)) for c in ordine]
    return out, dettaglio, enti_q, ente_nome, elenco


def _csv(path: Path, righe):
    with gzip.open(path, "wt", encoding="utf8", newline="") as f:
        w = csv.writer(f)
        for r in righe:
            w.writerow(["" if x is None else x for x in r])


def main(argv=None) -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--siope", type=Path, required=True)
    ap.add_argument("--anac", type=Path, required=True)
    ap.add_argument("--out", type=Path, required=True)
    ap.add_argument("--spec", type=Path, default=Path(__file__).resolve().parent / "specs/spesa-informatica.source.json")
    ap.add_argument("--righe", type=Path, help="cartella per le righe complete da caricare nel database")
    a = ap.parse_args(argv)
    spec = json.loads(a.spec.read_text(encoding="utf-8"))
    righe, totali, info, mesi, ignoti = pagamenti(a.siope)
    out, dettaglio, enti_q, ente_nome, elenco = riassunto_contratti(*contratti(a.anac))
    doc = dict(id="spesa-informatica", fonti=spec["fonti"], pagamenti=riassunto_pagamenti(righe, totali, info, ignoti), **out)
    testo = json.dumps(doc, ensure_ascii=False, indent=1)
    if anac.CF_PERSONA.search(testo):
        raise SystemExit("codice fiscale di persona nel risultato")
    a.out.write_text(testo + "\n", encoding="utf8")
    if a.righe:
        a.righe.mkdir(parents=True, exist_ok=True)
        _csv(a.righe / "pagamenti.csv.gz", ((e, info[e]["nome"], info[e]["gruppo"], y, c, v / 100) for (e, y, c), v in sorted(righe.items())))
        _csv(a.righe / "contratti.csv.gz", dettaglio)
        _csv(a.righe / "imprese.csv.gz", elenco)
        _csv(a.righe / "subappalti_enti.csv.gz", ((k, ente_nome[k], n, s) for k, (n, s) in sorted(enti_q.items())))
    print(json.dumps({"pagamenti": len(righe), "contratti": len(dettaglio), "enti_lavori": len(enti_q), "mesi": mesi[2026]}))


if __name__ == "__main__":
    main()
