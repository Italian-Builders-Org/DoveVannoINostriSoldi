#!/usr/bin/env python3
"""Dati del sito sulle società partecipate (issue #1072).

Dal dataset verificato in data/partecipate-pubbliche-1072 e dai cinque CSV MEF 2019-2023
(byte bloccati per SHA-256) ricava:
  - src/data/generated/partecipate-studio.json   per /studi/societa-partecipate
  - src/data/generated/partecipate-societa.json  per /partecipazioni/societa

Regole: vuoto resta null; lo zero di un bilancio interamente a zero è "non compilato"; i
pagamenti incompatibili con gli altri anni sono segnalati e tolti dai grafici, mai corretti.

Uso: python3 scripts/etl/partecipate_1072_sito.py --mef CARTELLA_CON_I_CSV_MEF
"""
import argparse
import collections
import csv
import gzip
import hashlib
import importlib.util
import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
BASE = ROOT / "data/partecipate-pubbliche-1072"
OUT = ROOT / "src/data/generated"
ANNI = list(range(2019, 2024))
ANNI_ANAC = list(range(2019, 2026))
CATEGORIE = ("legale", "gestionale", "fiscale_contabile", "revisione_audit")
DIRETTO = "AFFIDAMENTO DIRETTO"
SOGLIA = 140_000
MIN_RIPETUTI = 3


def _modulo(nome):
    spec = importlib.util.spec_from_file_location(nome, BASE / f"scripts/{nome}.py")
    m = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(m)
    return m


perdite_mef = _modulo("mef_perdite_ricorrenti")

MINUSCOLE = {"E", "ED", "DI", "DEL", "DELLA", "DELLE", "DEI", "DEGLI", "DELLO", "DA", "IN", "PER", "CON", "TRA", "FRA", "A", "AL", "ALLA",
             "SU", "IL", "LA", "LO", "LE", "I", "GLI", "ALL", "DELL", "NEL", "AND", "OF"}
SIGLE = {"EY", "LTD", "DLA", "SB", "VCO", "ATAC", "INVIMIT", "KPMG", "SOGEI", "SOGIN", "ANAS", "ACEA", "ENAV", "AMSA", "AMIU", "ASIA", "SMAT", "ACER", "ATER", "ALER", "AMAT",
         "ARIA", "ISMEA", "SACE", "SIMEST", "AMAG", "AMAP", "SISPI", "CTP", "GAIA", "ARST", "ACAM", "APES", "CIDIU", "TPER", "AMIAT", "SAT",
         "UNICO1", "GORI", "ETRA", "ASET", "SIA", "ACI", "RAI", "CAP", "CAV", "ABC", "ATM", "GTT", "AMT", "AVM", "CDP", "GSE", "PWC", "BDO", "RINA"}


def nome_breve(testo: str) -> str:
    """Nome leggibile: toglie le formule del registro imprese e il tutto maiuscolo."""
    t = re.sub(r"\s+", " ", testo).strip(" '\"")
    t = re.split(r"\s%\s", t)[0]  # denominazioni bilingui: resta quella italiana
    t = re.split(r"\(?\s*\b(?:DENOMINATA|DENOMINABILE|SIGLABILE|PER ESTESO|IN BREVE|IN FORMA ABBREVIATA|ABBREVIABILE|IN SIGLA|O IN FORMA|O IN BREVE|"
                 r"O IN SIGLA|OVVERO|BREVEMENTE|ENUNCIABILE|IN ABBREVIAZIONE|CON SIGLA|SIGLA)\b", t, maxsplit=1, flags=re.I)[0]
    t = re.sub(r"[\s(]+(?:E|ED|O)$", "", t.strip(" ,'\"(-–")).strip(" ,'\"(-–")
    if t != t.upper():
        return t
    for forma, sigla in FORME:
        t = re.sub(forma, sigla, t)
    t = re.sub(r"[\s,]*-\s*(?=S\.[A-Z.]+)", " ", t)
    t = re.sub(r"\b(S\.[A-Z.]+)(?:\s+\1)+", r"\1", t)
    t = re.sub(r"\b([A-Z]*)(A|E|I|O|U)'(?=[\s,.)-]|$)", lambda m: m.group(1) + ACCENTI[m.group(2)] if len(m.group(1)) > 1 else m.group(0), t)
    fuori = []
    for i, parola in enumerate(t.split(" ")):
        nuda = parola.strip("(),-")
        if nuda in FORMA_BREVE:
            fuori.append(parola.replace(nuda, FORMA_BREVE[nuda]))
        elif re.fullmatch(r"(?:[A-Z]{1,2}\.)+[A-Z]{0,3}\.?", nuda):
            fuori.append(parola)  # sigla puntata
        else:
            pezzi = re.split(r"([^A-ZÀ-Ý0-9]+)", parola)
            fuori.append("".join(p.lower() if p in ("L", "D", "DELL", "ALL", "NELL", "SULL") and pezzi[j + 1 : j + 2] == ["'"] and i
                                 else _parola(p, i == 0 and j == 0) for j, p in enumerate(pezzi)))
    return " ".join(fuori).strip(" ,-")


FORME = (
    (r"\bSOCIETA'? CONSORTILE PER AZIONI\b'?", "S.C.P.A."), (r"\bSOCIETA'? CONSORTILE A RESPONSABILITA'? LIMIT(?:ATA)?\b", "S.C.R.L."),
    (r"\bSOCIETA'? PER AZIONI\b'?", "S.P.A."), (r"\bSOCIETA'? A RESPONSABILITA'? LIMITATA\b", "S.R.L."),
    (r"\bSPA\b\.?|\bS\. ?P\. ?A\b\.?", "S.P.A."), (r"\bSRL\b\.?|\bS\. ?R\. ?L\b\.?", "S.R.L."), (r"\bSCRL\b\.?|\bSCARL\b\.?", "S.C.R.L."),
)
FORMA_BREVE = {"S.P.A.": "S.p.A.", "S.R.L.": "S.r.l.", "S.C.P.A.": "S.c.p.A.", "S.C.R.L.": "S.c.r.l.", "S.C.A": "S.c.a", "STP": "STP"}
CF_CORTE = {"AMT S.p.A. Genova": "03783930104", "Giulianova Patrimonio S.r.l.": "01607380670", "Cogesa S.p.A.": "92007760660",
            "Gran Sasso Acqua S.p.A.": "00083520668"}
ACCENTI = {"A": "À", "E": "È", "I": "Ì", "O": "Ò", "U": "Ù"}
# Nomi con cui le società sono conosciute; la denominazione ufficiale resta accanto.
NOMI_NOTI = {
    "80199230584": "Cassa Depositi e Prestiti", "02327910580": "Sogei", "06341981006": "ATAC Roma", "05017630152": "ARIA Lombardia",
    "05678721001": "Invitalia", "12441721003": "INVIMIT SGR", "02508160989": "BreBeMi (Società di Progetto)", "08555280018": "GTT Torino",
    "01349420529": "Sei Toscana", "00415280072": "Finaosta", "03096680271": "AVM Venezia", "05445891004": "AMA Roma", "05779721009": "Sogin",
    "97230720159": "ATM Milano", "05754381001": "GSE", "03829590276": "CAV - Concessioni Autostradali Venete", "05645680967": "CAL - Concessioni Autostradali Lombarde",
    "80012250041": "ACDA - Azienda Cuneese dell'Acqua", "16406341004": "SIMICO - Infrastrutture Milano Cortina", "00901100347": "SO.GE.A.P. Aeroporto di Parma",
    "07937540016": "SMAT Torino", "03818890109": "AMIU Genova", "07679350632": "ABC Napoli",
}


def _parola(p: str, prima: bool) -> str:
    if not p or not p[0].isalpha():
        return p
    if p in MINUSCOLE and not prima and (len(p) > 1 or p in "EAI"):
        return p.lower()
    if p in SIGLE or len(p) == 1 or (len(p) <= 4 and not re.search(r"[AEIOUÀ-Ý]", p)):
        return p
    return p[0] + p[1:].lower()


def nome_ente(t: str) -> str:
    """COMUNE DI ROMA CAPITALE (RM) -> Comune di Roma Capitale (RM)."""
    m = re.fullmatch(r"(.*?)(\s*\([A-Z]{2}\))?", t.strip())
    return nome_breve(m.group(1)) + (m.group(2) or "")


def risultato(revisione, coep, bilancio_compilato: bool):
    """Risultato d'esercizio: prima la serie della revisione periodica, poi il campo annuale."""
    if revisione is not None:
        return revisione
    return None if coep is None or (coep == 0 and not bilancio_compilato) else coep


def anni_anomali(pagamenti, valore_produzione):
    """Posizioni dei pagamenti oltre 20 milioni e oltre 10 volte gli altri anni (o la produzione)."""
    fuori = []
    for i, v in enumerate(pagamenti):
        if v is None or v < 20_000_000:
            continue
        altri = [x for j, x in enumerate(pagamenti) if j != i and x]
        metro = [max(altri)] if altri else []
        if valore_produzione and valore_produzione > 0:
            metro.append(valore_produzione)
        if metro and v > 10 * max(metro):
            fuori.append(i)
    return fuori


def euro(v):
    return None if v is None else round(v)


def regione(t):
    t = (t or "").strip()
    noti = {"EMILIA ROMAGNA": "Emilia-Romagna", "FRIULI VENEZIA GIULIA": "Friuli-Venezia Giulia", "TRENTINO ALTO ADIGE": "Trentino-Alto Adige",
            "VALLE D'AOSTA": "Valle d'Aosta"}
    k = re.sub(r"[-/]", " ", t.upper())
    for a, b in noti.items():
        if k.startswith(a):
            return b
    return t.title() or None


def leggi_mef(cartella: Path, sha: dict):
    percorsi = {}
    for p in cartella.rglob("*"):
        m = re.search(r"dati_partecipazioni_anno_(20\d\d)\.csv$", p.name, re.I)
        if m and int(m.group(1)) in ANNI:
            percorsi[int(m.group(1))] = p
    if sorted(percorsi) != ANNI:
        raise SystemExit(f"CSV MEF mancanti: trovati {sorted(percorsi)}")
    righe = {}
    for anno, p in percorsi.items():
        righe[anno], h = perdite_mef.leggi(p)
        if h != sha[str(anno)]:
            raise SystemExit(f"CSV MEF {anno} diverso da quello verificato")
    return righe


def schede_mef(righe):
    num, cf = perdite_mef.num, perdite_mef.cf
    coep, compilato, pagamenti = collections.defaultdict(dict), collections.defaultdict(dict), collections.defaultdict(dict)
    for anno in ANNI:
        for r in righe[anno]:
            k = cf(r["Partecipata Codice Fiscale"])
            v = num(r["Partecipata Risultato d'esercizio - CO.E.P."])
            if v is not None:
                coep[k][anno] = v
                compilato[k][anno] = compilato[k].get(anno, False) or any(
                    num(r[f"Partecipata {c} - CO.E.P."]) for c in ("Valore della produzione", "Costo della produzione", "Patrimonio Netto"))
            voci = [num(r[f"Totale oneri - Importo pagato c/{c}"]) for c in ("residui", "competenza")]
            if any(v is not None for v in voci):
                pagamenti[k][anno] = pagamenti[k].get(anno, 0) + sum(v or 0 for v in voci)
    gruppi = collections.defaultdict(list)
    for r in righe[2023]:
        k = cf(r["Partecipata Codice Fiscale"])
        if re.fullmatch(r"\d{11}", k) and r["Partecipata Forma Giuridica"].startswith("Societ"):
            gruppi[k].append(r)
    out = {}
    for k, v in gruppi.items():
        r = v[0]
        si = lambda campo: any(x[campo].strip().upper() in ("SI", "SÌ") for x in v)  # noqa: E731
        soci = sorted(((num(x["Quota partecipazione diretta (%)"]), x["Amministrazione Denominazione"].strip()) for x in v
                       if num(x["Quota partecipazione diretta (%)"])), key=lambda t: (-t[0], t[1]))
        addetti = {int(num(x["Partecipata Numero di addetti"])) for x in v if num(x["Partecipata Numero di addetti"]) is not None}
        vp, pn = num(r["Partecipata Valore della produzione - CO.E.P."]), num(r["Partecipata Patrimonio Netto - CO.E.P."])
        bilancio = compilato[k].get(2023, False)
        paga = [pagamenti[k].get(a) for a in ANNI]
        out[k] = {
            "cf": k, "nome": NOMI_NOTI.get(k) or nome_breve(r["Partecipata Denominazione"]), "denominazione": re.sub(r"\s+", " ", r["Partecipata Denominazione"]).strip(" '"),
            "regione": regione(r["Partecipata Regione Sede"]), "comune": r["Partecipata Comune Sede"].strip() or None,
            "stato": r["Partecipata Stato Giuridico"].strip() or None, "settore": r["Partecipata Divisione ATECO"].strip().capitalize() or None,
            "controllo": any(x["Tipo controllo"].startswith("controllo") for x in v),
            "quotata": si("Emittente Azioni Quotate") or si("Società controllata da una quotata") or si("Società controllata da una quotata dichiarata"),
            "addetti": addetti.pop() if len(addetti) == 1 else None,
            "risultati": [euro(risultato(num(r[f"Risultato d'esercizio {a}"]), coep[k].get(a), compilato[k].get(a, False))) for a in ANNI],
            "produzione": euro(vp) if bilancio else None, "patrimonio": euro(pn) if bilancio else None,
            "soci": [[nome_ente(n), float(q)] for q, n in soci[:5]], "nSoci": len(v),
            "pagamenti": [euro(p) for p in paga], "anomali": anni_anomali([None if p is None else float(p) for p in paga], float(vp or 0)),
        }
    return out


def contratti():
    with gzip.open(BASE / "anac_consulenze_contratti.csv.gz", "rt", encoding="utf-8", newline="") as f:
        tutti = list(csv.DictReader(f))
    for r in tutti:
        r["cent"] = round(float(r["importo_aggiudicato_eur"]) * 100) if r["importo_aggiudicato_eur"] else None
        r["anno"] = int(r["anno"])
    return tutti


def valido(r):
    return r["stato_importo"] == "valido" and r["categoria"] in CATEGORIE


def tot(righe):
    return {"n": len(righe), "eur": round(sum(r["cent"] for r in righe) / 100)}


def nomi_fornitori(righe):
    nomi = collections.defaultdict(collections.Counter)
    for r in righe:
        if r["fornitore"]:
            nomi[r["cf_fornitore"]][r["fornitore"]] += 1
    fissi = {"03351570969": "EY Tax & Law (Studio Legale Tributario)", "13134301004": "Lipani", "06351520587": "Gianni & Origoni",
             "05724831002": "Engineering", "12735620150": "BonelliErede",
             "06234620968": "PwC Business Services", "12979880155": "PricewaterhouseCoopers (PwC)", "08122350153": "CBA Studio Legale e Tributario"}
    out = {cf: fissi.get(cf) or nome_breve(c.most_common(1)[0][0]) for cf, c in nomi.items()}
    # Un nome senza elementi distintivi resta riconoscibile solo con la partita IVA.
    return {cf: f"{n} (P.IVA {cf})" if re.fullmatch(r"(?i)studio (legale )?associato|studio legale|avvocati associati", n) else n for cf, n in out.items()}


def consulenze_societa(righe, nomi):
    per = collections.defaultdict(list)
    for r in righe:
        per[r["cf_societa"]].append(r)
    out = {}
    for cf, v in per.items():
        ok = [r for r in v if valido(r)]
        c = {**tot(ok), "fuori": len(v) - len(ok)}
        if ok:
            f = collections.defaultdict(list)
            for r in ok:
                if r["cf_fornitore"]:
                    f[r["cf_fornitore"]].append(r)
            primi = sorted(f.items(), key=lambda t: (-tot(t[1])["eur"], t[0]))[:6]
            c |= {
                "anni": [list(tot([r for r in ok if r["anno"] == a]).values()) for a in ANNI_ANAC],
                "categorie": {k: list(tot([r for r in ok if r["categoria"] == k]).values()) for k in CATEGORIE if any(r["categoria"] == k for r in ok)},
                "diretti": list(tot([r for r in ok if r["procedura"] == DIRETTO]).values()),
                "fornitori": [{"cf": k, "nome": nomi[k], **tot(x)} for k, x in primi],
                "altriFornitori": len(ok) - sum(len(x) for _, x in primi),
                "contratti": [{"cig": r["cig"], "data": r["data_pubblicazione"], "cat": r["categoria"], "eur": round(r["cent"] / 100),
                               "diretto": r["procedura"] == DIRETTO, "fornitore": nomi.get(r["cf_fornitore"])}
                              for r in sorted(ok, key=lambda r: (-r["cent"], r["cig"]))[:8]],
            }
        out[cf] = c
    return out


def procedura(p):
    if p == DIRETTO:
        return "diretto"
    if "AFFIDAMENTO DIRETTO" in p or "ADESIONE" in p:
        return "adesione_in_house"
    if p in ("PROCEDURA APERTA", "PROCEDURA RISTRETTA", "PROCEDURA DI GARA", "PROCEDURA COMPETITIVA CON NEGOZIAZIONE", "SISTEMA DINAMICO DI ACQUISIZIONE") \
            or "INDICE UNA GARA" in p or "CON PREVIA INDIZIONE" in p or p == "PROCEDURA NEGOZIATA PREVIA PUBBLICAZIONE":
        return "gara"
    return "negoziata" if p.startswith("PROCEDURA NEGOZIATA") else "altro"


def fasce(righe, da, a, passo=5_000):
    c = collections.Counter((r["cent"] // (passo * 100) * passo, r["categoria"] == "legale") for r in righe)
    return [{"da": x, "legale": c[x, True], "altro": c[x, False]} for x in range(da, a, passo)]


def studio(mef, righe, nomi, righe_2023):
    sintesi = json.loads((BASE / "anac_consulenze_sintesi.json").read_text(encoding="utf-8"))
    controllate = {s["cf"] for s in sintesi["societa"] if s["controllo_pubblico"]}
    perdite = json.loads((BASE / "mef_perdite_ricorrenti_2019_2023.json").read_text(encoding="utf-8"))
    base = [r for r in righe if valido(r) and r["cf_societa"] in controllate]
    recenti = [r for r in base if r["anno"] >= 2024]
    diretti = [r for r in recenti if r["procedura"] == DIRETTO]
    vicini = [r for r in diretti if 13_500_000 <= r["cent"] < 14_000_000]
    nome = lambda cf: mef[cf]["nome"]  # noqa: E731

    per_societa = collections.defaultdict(list)
    fornitori = collections.defaultdict(list)
    coppie = collections.defaultdict(list)
    for r in base:
        per_societa[r["cf_societa"]].append(r)
        if r["cf_fornitore"]:
            fornitori[r["cf_fornitore"]].append(r)
    for r in diretti:
        if r["cf_fornitore"]:
            coppie[r["cf_societa"], r["cf_fornitore"]].append(r)
    ripetuti = [(k, v) for k, v in coppie.items() if len(v) >= MIN_RIPETUTI and all(r["cent"] < SOGLIA * 100 for r in v)
                and sum(r["cent"] for r in v) > SOGLIA * 100]
    ripetuti.sort(key=lambda t: (-sum(r["cent"] for r in t[1]), t[0]))
    ordinate = sorted(per_societa.items(), key=lambda t: (-tot(t[1])["eur"], t[0]))
    ordinati = sorted(fornitori.items(), key=lambda t: (-tot(t[1])["eur"], t[0]))

    # Perimetro della Tabella III.7 del Rapporto MEF: 2.833 società.
    tabella = {}
    for r in righe_2023:
        if perdite_mef.nel_perimetro(r):
            tabella[perdite_mef.cf(r["Partecipata Codice Fiscale"])] = regione(r["Partecipata Regione Sede"])
    ricorrenti = perdite["societa"]
    per_regione = collections.Counter(regione(p["regione"]) for p in ricorrenti)
    osservate = collections.Counter(tabella.values())
    lorde = lambda p: -sum(v for v in p["risultati_eur"].values() if v < 0)  # noqa: E731
    contenzioso = json.loads((BASE / "contenzioso_consulenze_bilanci.json").read_text(encoding="utf-8"))["voci"]
    bilanci = {s["id"]: s for s in json.loads((BASE / "schede_note_integrative.json").read_text(encoding="utf-8"))["societa"]}

    return {
        "schemaVersion": 1,
        "totali": {**tot(base), "societa": len(per_societa), "perimetro": sintesi["societa_nel_perimetro_di_controllo"],
                   "diretti": tot([r for r in base if r["procedura"] == DIRETTO])},
        "categorie": {c: tot([r for r in base if r["categoria"] == c]) for c in CATEGORIE},
        "anni": [{"anno": a, **tot([r for r in base if r["anno"] == a]),
                  "sotto40": tot([r for r in base if r["anno"] == a and r["cent"] < 4_000_000])} for a in ANNI_ANAC],
        "procedure": {p: tot([r for r in base if procedura(r["procedura"]) == p]) for p in ("diretto", "adesione_in_house", "negoziata", "gara", "altro")},
        "tipiFornitore": {k: tot([r for r in base if r["tipo_fornitore"] == k]) for k in sorted({r["tipo_fornitore"] for r in base})},
        "societa": [{"cf": cf, "nome": nome(cf), **tot(v), "categorie": {c: tot([r for r in v if r["categoria"] == c])["eur"] for c in CATEGORIE}}
                    for cf, v in ordinate[:15]],
        "fornitori": [{"cf": cf, "nome": nomi[cf], "clienti": len({r["cf_societa"] for r in v}), **tot(v)} for cf, v in ordinati[:15]],
        "primi10Eur": sum(tot(v)["eur"] for _, v in ordinati[:10]),
        "soglia": {
            "eur": SOGLIA, "diretti": len(diretti), "fasce": fasce(diretti, 100_000, 180_000),
            "altreProcedure": fasce([r for r in recenti if procedura(r["procedura"]) in ("gara", "negoziata", "altro")], 100_000, 180_000),
            "vicini": tot(vicini), "vicineSocieta": len({r["cf_societa"] for r in vicini}),
            "peso": [{"nome": nome(cf), "n": n} for cf, n in collections.Counter(r["cf_societa"] for r in vicini).most_common(5)],
            "prima": fasce([r for r in base if r["procedura"] == DIRETTO and "2021-07" <= r["data_pubblicazione"][:7] <= "2023-06"], 100_000, 180_000),
        },
        "ripetuti": {
            "minimo": MIN_RIPETUTI, "n": len(ripetuti), "eur": sum(tot(v)["eur"] for _, v in ripetuti),
            "soloLegali": sum(all(r["categoria"] == "legale" for r in v) for _, v in ripetuti),
            "coppie": [{"cf": a, "societa": nome(a), "cfFornitore": b, "fornitore": nomi[b], "legale": all(r["categoria"] == "legale" for r in v),
                        "contratti": [{"cig": r["cig"], "data": r["data_pubblicazione"], "eur": round(r["cent"] / 100, 2)}
                                      for r in sorted(v, key=lambda r: (r["data_pubblicazione"], r["cig"]))]}
                       for (a, b), v in ripetuti],
        },
        "perdite": {
            "anniInPerdita": [{"anni": i, "n": n} for i, n in enumerate(perdite["riconciliazione_tabella_III_7"]["per_esercizi_in_perdita"])],
            "n": len(ricorrenti), "perditeLordeEur": round(sum(lorde(p) for p in ricorrenti)),
            "nettoEur": round(sum(p["somma_risultati_eur"] for p in ricorrenti)),
            "prime": [{"cf": p["cf"], "nome": nome(p["cf"]), "regione": regione(p["regione"]), "stato": p["stato_giuridico"],
                       "controllo": mef[p["cf"]]["controllo"], "lordeEur": round(lorde(p)), "risultati": [round(v) for v in p["risultati_eur"].values()]}
                      for p in sorted(ricorrenti, key=lambda p: (-lorde(p), p["cf"]))[:20]],
            "regioni": [{"nome": k, "osservate": n, "ricorrenti": per_regione.get(k, 0)} for k, n in sorted(osservate.items(), key=lambda t: str(t[0]))],
            "consulenze": tot([r for r in righe if valido(r) and r["cf_societa"] in {p["cf"] for p in ricorrenti}]),
        },
        "crediti": sorted(({"cf": s["codice_fiscale_piva"], "nome": nome(s["codice_fiscale_piva"]), "anno": s["anno_esercizio"], "eur": s["fondo_svalutazione_crediti_eur"],
                            "nota": s["nota_fondo_svalutazione"]} for s in bilanci.values() if s["fondo_svalutazione_crediti_eur"]), key=lambda x: -x["eur"]),
        "contenzioso": [{"cf": bilanci[v["scheda"]]["codice_fiscale_piva"], "nome": nome(bilanci[v["scheda"]]["codice_fiscale_piva"]),
                         "anno": bilanci[v["scheda"]]["anno_esercizio"], "tipo": v["tipo"], "voce": v["voce"], "eur": v["valore_eur"],
                         "pagina": v["pagina_pdf"]} for v in contenzioso],
        "corteConti": [{**d, "cf": CF_CORTE.get(d["societa"])} for d in
                       json.loads((BASE / "corte_conti_delibere_societa.json").read_text(encoding="utf-8"))["delibere"]],
        "bilanci": [{"nome": nome(bilanci[f["id_societa"]]["codice_fiscale_piva"]), "titolo": f["titolo"], "url": f["url"], "id": f["id_societa"], "cf": bilanci[f["id_societa"]]["codice_fiscale_piva"]}
                    for f in json.loads((BASE / "manifest_fonti.json").read_text(encoding="utf-8"))["fonti_bilanci_societa"]],
    }


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--mef", required=True, type=Path)
    a = ap.parse_args()
    perdite = json.loads((BASE / "mef_perdite_ricorrenti_2019_2023.json").read_text(encoding="utf-8"))
    righe_mef = leggi_mef(a.mef, perdite["sha256_csv"])
    mef = schede_mef(righe_mef)
    righe = contratti()
    nomi = nomi_fornitori(righe)
    # Società con contratti o bilanci letti ma fuori dal censimento per forma giuridica (ABC Napoli).
    for s in json.loads((BASE / "schede_note_integrative.json").read_text(encoding="utf-8"))["societa"]:
        k = s["codice_fiscale_piva"]
        if k not in mef:
            mef[k] = {"cf": k, "nome": NOMI_NOTI.get(k) or s["ragione_sociale"], "denominazione": s["ragione_sociale"], "regione": regione(s["regione"]), "comune": s["comune"],
                      "stato": None, "settore": s["settore"], "controllo": False, "quotata": False, "addetti": None, "risultati": [None] * 5,
                      "produzione": None, "patrimonio": None, "soci": [], "nSoci": 0, "pagamenti": [None] * 5, "anomali": [], "fuoriCensimento": True}
    dati = studio(mef, righe, nomi, righe_mef[2023])
    consulenze = consulenze_societa(righe, nomi)
    ricorrenti = {p["cf"]: p for p in perdite["societa"]}
    orfani = set(consulenze) - set(mef) | set(ricorrenti) - set(mef)
    if orfani:
        raise SystemExit(f"Società senza anagrafica MEF: {sorted(orfani)[:5]}")
    societa = []
    for k in sorted(mef, key=lambda k: (mef[k]["nome"].casefold(), k)):
        s = mef[k]
        if k in ricorrenti:
            s["perditeRicorrenti"] = ricorrenti[k]["esercizi_in_perdita"]
        if k in consulenze:
            s["consulenze"] = consulenze[k]
        societa.append({c: v for c, v in s.items() if not (c == "denominazione" and v == s["nome"])})
    righe_json = json.dumps({"schemaVersion": 1, "anni": ANNI, "anniConsulenze": ANNI_ANAC, "societa": societa}, ensure_ascii=False, separators=(",", ":"))
    corpo = (righe_json.replace('},{"cf":', '},\n{"cf":') + "\n").encode()
    # Il sito rifiuta un elenco che non corrisponde allo studio con cui è stato generato.
    dati["elenco"] = {"sha256": hashlib.sha256(corpo).hexdigest(), "societa": len(societa), "controllate": sum(s["controllo"] for s in societa)}
    (OUT / "partecipate-societa.json").write_bytes(corpo)
    (OUT / "partecipate-studio.json").write_bytes((json.dumps(dati, ensure_ascii=False, indent=1) + "\n").encode())
    print(json.dumps(dati["elenco"]))


if __name__ == "__main__":
    main()
