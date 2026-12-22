#!/usr/bin/env python3
"""Contratti di consulenza delle società partecipate, 2019-2025, dai dati aperti ANAC (BDNCP).

Cosa misura: valori AGGIUDICATI dichiarati ad ANAC da società del censimento MEF 2023.
Non sono pagamenti. Prima del 2024 molti contratti sotto 40.000 euro non compaiono: gli anni
2019-2023 e 2024-2025 non sono confrontabili. Gli incarichi a professionisti senza CIG restano
fuori.

Perimetro: società (non enti, consorzi o fondazioni) per cui almeno un'amministrazione dichiara
una forma di controllo pubblico, escluse quotate e controllate di quotate; più le società con
perdite ricorrenti e quelle delle schede di questo dataset, che hanno un proprio indicatore.

Categorie, dal CPV prevalente (vedi categoria()). Restano visibili ma FUORI dai totali:
  - recupero crediti (dall'oggetto): è un servizio, non una consulenza;
  - trasformazione digitale (dall'oggetto): software e supporto informatico registrati con un
    codice da consulenza, quasi tutti in adesione a gare Consip;
  - sicurezza sul lavoro (CPV 79417): spesso un obbligo di legge (RSPP);
  - accordi quadro e convenzioni: l'importo è un massimale, a volte per altri enti (Consip);
  - procedure senza aggiudicazione o con più aggiudicazioni per lo stesso CIG;
  - i casi letti uno per uno in ESCLUSI_A_MANO (rivisti tutti i contratti da 1 milione in su);
  - importi anomali: aggiudicato oltre 5 volte il lotto, o da 100 milioni in su.
Certificazioni e firme digitali (CPV 7913) sono escluse del tutto.

I fornitori con codice fiscale di 16 caratteri (persone fisiche) sono contati, non nominati.

Uso: python3 -I consulenze_anac.py --anac CARTELLA_ZIP --mef CSV_MEF_2023 --dati CARTELLA_DATASET
"""
import argparse
import collections
import csv
import gzip
import html
import io
import json
import re
import zipfile
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

ANNI = range(2019, 2026)
CATEGORIE_CONSULENZA = ("legale", "gestionale", "fiscale_contabile", "revisione_audit")
CATEGORIE_ESCLUSE = ("trasformazione_digitale", "recupero_crediti", "sicurezza", "altro_servizio")
DIGITALE = re.compile(r"DIGITAL|SOFTWARE|POWER BI|\bSIREAL\b|INFORMATIC")
ESCLUSI_A_MANO = {
    "84163954DE": "front office, call center e fatturazione",
    "B833371D68": "gestione di fondi pensione",
    "8338150B0B": "verifiche ispettive sulle forniture Consip",
    "A01E5ED07A": "verifiche ispettive sulle forniture Consip",
}
IMPORTO_MASSIMO = 100_000_000
RAPPORTO_ANOMALO = 5
csv.field_size_limit(10**9)

CAMPI = ["cig", "cf_societa", "denominazione", "anno", "data_pubblicazione", "categoria", "cpv",
         "oggetto", "procedura", "modalita", "importo_lotto_eur", "importo_aggiudicato_eur",
         "stato_importo", "fornitore", "cf_fornitore", "tipo_fornitore"]


def categoria(cpv: str, oggetto: str) -> str | None:
    c = (cpv or "")[:8]
    if c.startswith("7913") or c[:3] not in ("791", "792", "794"):
        return None
    o = (oggetto or "").upper()
    if "RECUPER" in o and "CREDIT" in o:
        return "recupero_crediti"
    if DIGITALE.search(o):
        return "trasformazione_digitale"
    if c.startswith("791"):
        return "legale"
    if c.startswith("79212"):
        return "revisione_audit"
    if c.startswith("792"):
        return "fiscale_contabile"
    return "sicurezza" if c.startswith("79417") else "gestionale"


OMESSO = "[omesso: può contenere nomi di persone]"


def oggetto_pubblicabile(testo: str, cat: str, tipo: str) -> str:
    """Gli oggetti citano avvocati, dipendenti e parti in causa: dove è probabile, il testo si
    omette per intero, perché riconoscere i nomi uno a uno non è affidabile. Resta il CIG."""
    t = re.sub(r"\s+", " ", re.sub(r"<[^>]+>", " ", html.unescape(html.unescape(testo))))[:240].strip()
    if (cat in ("legale", "recupero_crediti") or tipo not in ("impresa_o_studio", "raggruppamento_o_piu_soggetti")
            or re.search(r"\b(avv|avvocat[oi]|dott|dr|sig|prof|ing|geom|rag|arch)\b\.?|\bc/|\bcontro\b|giudizio|ricorso|causa", t, re.I)):
        return OMESSO
    return t


def e_accordo_quadro(modalita: str, oggetto: str, cig_padre: str) -> bool:
    """Vero per l'accordo madre (massimale), falso per i contratti che ne discendono."""
    m, o = (modalita or "").upper(), (oggetto or "").upper()
    if cig_padre or "DISCENDENTE" in m:
        return False
    if m.startswith(("ACCORDO QUADRO", "CONVENZIONE")):
        return True
    return "ACCORDO QUADRO" in o and "ADESION" not in o and "CONTRATTO ESECUTIVO" not in o \
        and "CONTRATTO ATTUATIVO" not in o and "CONTRATTO SPECIFICO" not in o


def numero(x):
    """Un importo assente resta None, mai zero."""
    return float(x) if x not in (None, "") else None


def stato_importo(accordo: bool, aggiudicazioni: list, lotto) -> tuple:
    """(stato, importo aggiudicato). Solo lo stato "valido" entra nei totali."""
    if not aggiudicazioni or not any(a["esito"] == "AGGIUDICATA" for a in aggiudicazioni):
        return "non_aggiudicato", None
    if len(aggiudicazioni) > 1:
        return "piu_aggiudicazioni", None
    v = numero(aggiudicazioni[0]["importo_aggiudicazione"])
    if v is None or v <= 0:
        return "importo_mancante", None
    if v >= IMPORTO_MASSIMO or (lotto and v > RAPPORTO_ANOMALO * lotto):
        return "anomalo", v
    return ("accordo_quadro" if accordo else "valido"), v


def fornitore(soggetti: list) -> tuple:
    """(nome, cf, tipo). Le persone fisiche non sono nominate; un gruppo resta un gruppo."""
    cfs = {(s["codice_fiscale"] or "").strip().upper() for s in soggetti}
    if not soggetti:
        return "", "", "non_indicato"
    if len(cfs) > 1:
        return "", "", "raggruppamento_o_piu_soggetti"
    cf = cfs.pop()
    if re.fullmatch(r"\d{11}", cf):
        return re.sub(r"\s+", " ", html.unescape(soggetti[0]["denominazione"] or "")).strip(), cf, "impresa_o_studio"
    # Tutto il resto, codici malformati compresi, può identificare una persona.
    return "", "", "persona_fisica" if re.fullmatch(r"[A-Z0-9]{16}", cf) else "codice_non_valido"


def apri(percorso):
    z = zipfile.ZipFile(percorso)
    nomi = z.namelist()
    assert len(nomi) == 1, (percorso, nomi)
    return csv.DictReader(io.TextIOWrapper(z.open(nomi[0]), "utf-8-sig", newline=""), delimiter=";")


def societa_mef(percorso) -> dict:
    out = {}
    with open(percorso, encoding="cp1252", newline="") as f:
        for r in csv.DictReader(f, delimiter=";"):
            cf = r["Partecipata Codice Fiscale"].strip().strip("[]").strip()
            if not re.fullmatch(r"\d{11}", cf) or not r["Partecipata Forma Giuridica"].startswith("Societ"):
                continue
            s = out.setdefault(cf, {"nome": re.sub(r"\s+", " ", r["Partecipata Denominazione"]).strip(" '"),
                                    "regione": r["Partecipata Regione Sede"], "controllo": False, "quotata": False})
            s["controllo"] |= r["Tipo controllo"].startswith("controllo")
            s["quotata"] |= any(r[k].strip().upper() in ("SI", "SÌ") for k in (
                "Emittente Azioni Quotate", "Società controllata da una quotata",
                "Società controllata da una quotata dichiarata"))
    return out


def leggi_mese(arg):
    percorso, cfs = arg
    righe = []
    for r in apri(percorso):
        if (r["cf_amministrazione_appaltante"] or "").strip() in cfs and (r["cod_cpv"] or "")[:3] in ("791", "792", "794"):
            righe.append(r)
    return righe


def leggi_tabella(arg):
    percorso, cigs = arg
    return [r for r in apri(percorso) if r["cig"] in cigs]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--anac", required=True, type=Path)
    ap.add_argument("--mef", required=True, type=Path)
    ap.add_argument("--dati", required=True, type=Path, help="cartella data/partecipate-pubbliche-1072")
    a = ap.parse_args()
    mef = societa_mef(a.mef)
    perdite = {s["cf"] for s in json.loads((a.dati / "mef_perdite_ricorrenti_2019_2023.json").read_text())["societa"]}
    schede = {s["codice_fiscale_piva"]: s["ragione_sociale"]
              for s in json.loads((a.dati / "schede_note_integrative.json").read_text())["societa"]}
    controllate = {cf for cf, s in mef.items() if s["controllo"] and not s["quotata"]}
    cfs = controllate | perdite | set(schede)

    mesi = sorted(p for y in ANNI for p in a.anac.glob(f"cig_csv_{y}_*.zip"))
    assert len(mesi) == 12 * len(ANNI), len(mesi)
    per_cig = collections.defaultdict(list)
    with ProcessPoolExecutor(4) as ex:
        for righe in ex.map(leggi_mese, [(m, cfs) for m in mesi]):
            for r in righe:
                per_cig[r["cig"]].append(r)
        # CPV secondari: la categoria viene solo dal CPV prevalente.
        cig = {k: next(r for r in v if r["flag_prevalente"] == "1") for k, v in per_cig.items()
               if any(r["flag_prevalente"] == "1" for r in v)}
        cig = {k: r for k, r in cig.items() if r["stato"] == "ATTIVO"
               and categoria(r["cod_cpv"], f"{r['oggetto_gara']} {r['oggetto_lotto']}")}
        chiavi = set(cig)
        t1, t2 = ex.map(leggi_tabella, [(a.anac / "aggiudicazioni_csv.zip", chiavi), (a.anac / "aggiudicatari_csv.zip", chiavi)])
    agg, sog = collections.defaultdict(dict), collections.defaultdict(list)
    for r in t1:
        agg[r["cig"]][r["id_aggiudicazione"]] = r
    for r in t2:
        if r not in sog[r["cig"]]:
            sog[r["cig"]].append(r)

    righe = []
    for k, r in cig.items():
        testo = f"{r['oggetto_gara']} {r['oggetto_lotto']}"
        lotto = numero(r["importo_lotto"])
        stato, importo = stato_importo(e_accordo_quadro(r["modalita_realizzazione"], testo, r["cig_accordo_quadro"]),
                                       list(agg[k].values()), lotto)
        nome, cf_f, tipo = fornitore(sog[k])
        cf = r["cf_amministrazione_appaltante"].strip()
        cat = "altro_servizio" if k in ESCLUSI_A_MANO else categoria(r["cod_cpv"], testo)
        righe.append(dict(zip(CAMPI, [
            k, cf, mef[cf]["nome"] if cf in mef else schede.get(cf) or r["denominazione_amministrazione_appaltante"],
            int(r["anno_pubblicazione"]), r["data_pubblicazione"], cat, r["cod_cpv"],
            oggetto_pubblicabile(r["oggetto_lotto"] or r["oggetto_gara"], cat, tipo), r["tipo_scelta_contraente"],
            r["modalita_realizzazione"], lotto, importo, stato, nome, cf_f, tipo])))
    righe.sort(key=lambda x: x["cig"])
    with open(a.dati / "anac_consulenze_contratti.csv.gz", "wb") as f, \
            gzip.GzipFile(filename="", fileobj=f, mode="wb", mtime=0) as g, \
            io.TextIOWrapper(g, "utf-8", newline="") as t:
        w = csv.DictWriter(t, CAMPI, lineterminator="\n")
        w.writeheader()
        w.writerows(righe)
    sintesi = riassumi(righe, controllate, perdite, set(schede), mef)
    (a.dati / "anac_consulenze_sintesi.json").write_text(json.dumps(sintesi, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print(json.dumps({k: v for k, v in sintesi.items() if k != "societa"}, ensure_ascii=False, indent=1))


def somma(righe):
    return {"contratti": len(righe), "importo_aggiudicato_eur": round(sum(r["importo_aggiudicato_eur"] for r in righe), 2)}


def riassumi(righe, controllate, perdite, schede, mef):
    def entra(r):
        return r["stato_importo"] == "valido" and r["categoria"] in CATEGORIE_CONSULENZA
    base = [r for r in righe if r["cf_societa"] in controllate]
    validi = [r for r in base if entra(r)]
    societa = []
    gruppi = collections.defaultdict(list)
    for r in righe:
        gruppi[r["cf_societa"]].append(r)
    for cf, v in gruppi.items():
        ok = [r for r in v if entra(r)]
        societa.append({
            "cf": cf, "denominazione": v[0]["denominazione"], "regione": mef.get(cf, {}).get("regione"),
            "controllo_pubblico": cf in controllate, "perdite_ricorrenti": cf in perdite, "scheda": cf in schede,
            **somma(ok),
            "per_categoria": {c: somma([r for r in ok if r["categoria"] == c]) for c in CATEGORIE_CONSULENZA if any(r["categoria"] == c for r in ok)},
            "per_anno": {str(y): somma([r for r in ok if r["anno"] == y]) for y in ANNI if any(r["anno"] == y for r in ok)},
            "contratti_fuori_dai_totali": len(v) - len(ok)})
    societa.sort(key=lambda s: (-s["importo_aggiudicato_eur"], s["cf"]))
    imprese = collections.defaultdict(list)
    for r in validi:
        if r["tipo_fornitore"] == "impresa_o_studio":
            imprese[r["cf_fornitore"]].append(r)
    return {
        "misura": "Valore aggiudicato dichiarato ad ANAC. Non sono pagamenti.",
        "periodo": "2019-2025 (anno di pubblicazione del CIG)",
        "avvertenza": "Dal 2024 ANAC pubblica anche i contratti sotto 40.000 euro: gli anni prima e dopo non sono confrontabili.",
        "societa_nel_perimetro_di_controllo": len(controllate),
        "societa_con_almeno_un_contratto_nei_totali": len({r["cf_societa"] for r in validi}),
        "totale": somma(validi),
        "per_categoria": {c: somma([r for r in validi if r["categoria"] == c]) for c in CATEGORIE_CONSULENZA},
        "per_anno": {str(y): somma([r for r in validi if r["anno"] == y]) for y in ANNI},
        "per_procedura": {p: somma([r for r in validi if r["procedura"] == p])
                          for p, _ in collections.Counter(r["procedura"] for r in validi).most_common()},
        "per_tipo_fornitore": {p: somma([r for r in validi if r["tipo_fornitore"] == p])
                               for p, _ in collections.Counter(r["tipo_fornitore"] for r in validi).most_common()},
        "fuori_dai_totali": {
            "per_stato": dict(collections.Counter(r["stato_importo"] for r in base if r["stato_importo"] != "valido").most_common()),
            "per_categoria_esclusa": {c: somma([r for r in base if r["categoria"] == c and r["stato_importo"] == "valido"])
                                      for c in CATEGORIE_ESCLUSE}},
        "perdite_ricorrenti": somma([r for r in righe if r["cf_societa"] in perdite and entra(r)]),
        "schede": somma([r for r in righe if r["cf_societa"] in schede and entra(r)]),
        "primi_fornitori": [{"cf": cf, "denominazione": collections.Counter(r["fornitore"] for r in v).most_common(1)[0][0], "societa_clienti": len({r["cf_societa"] for r in v}), **somma(v)}
                            for cf, v in sorted(imprese.items(), key=lambda t: (-somma(t[1])["importo_aggiudicato_eur"], t[0]))[:30]],
        "societa": societa,
    }


if __name__ == "__main__":
    main()
