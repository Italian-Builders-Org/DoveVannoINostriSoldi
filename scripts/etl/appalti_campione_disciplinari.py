#!/usr/bin/env python3
"""Estrae un campione stratificato di gare di cui leggere a mano il disciplinare, e misura
l'accordo tra due codificatori.

Strati: natura del contratto x fascia di valore del lotto x macroarea. Da ogni strato si estraggono
al massimo N gare con un seme fisso, così il campione si può rifare identico. Una quota di ogni
strato (almeno una gara) va codificata due volte da persone diverse.

Input: file CSV dei CIG ANAC (una riga per lotto) con i campi cig, oggetto_principale_contratto,
importo_lotto, sezione_regionale, tipo_scelta_contraente, oggetto_lotto e
denominazione_amministrazione_appaltante.

Uso:
  python3 appalti_campione_disciplinari.py campione --cig cig_2025.csv --out campione.csv \
     --per-strato 5 --quota-doppia 0.2 --seme 20261215
  python3 appalti_campione_disciplinari.py accordo --prima codifica_a.csv --seconda codifica_b.csv \
     --campo tipo_formula
"""
import argparse
import csv
import random
from collections import Counter, defaultdict

AREE = {
    "Nord Ovest": ("PIEMONTE", "VALLE D'AOSTA", "VALLE D AOSTA", "LIGURIA", "LOMBARDIA"),
    "Nord Est": ("TRENTINO", "BOLZANO", "TRENTO", "VENETO", "FRIULI", "EMILIA"),
    "Centro": ("TOSCANA", "UMBRIA", "MARCHE", "LAZIO"),
    "Sud e Isole": ("ABRUZZO", "MOLISE", "CAMPANIA", "PUGLIA", "BASILICATA", "CALABRIA", "SICILIA", "SARDEGNA"),
}

# Le soglie seguono le fasce usate da ANAC nel rapporto quadrimestrale, con il taglio a 140 mila
# euro (affidamento diretto per servizi e forniture) al posto di 150 mila.
FASCE = (
    (40_000, "40 mila-140 mila"),
    (140_000, "140 mila-1 mln"),
    (1_000_000, "1-5 mln"),
    (5_000_000, "5 mln e oltre"),
)

# Senza disciplinare non c'è niente da codificare.
SENZA_DISCIPLINARE = ("AFFIDAMENTO DIRETTO",)

CAMPI_SCHEDA = (
    "esperienza_richiesta",          # si / no / non indicato
    "esperienza_anni",               # numero di anni considerati
    "esperienza_importo_minimo",     # euro
    "esperienza_su_base_gara",       # importo minimo / base di gara, calcolato dopo
    "committenti_ammessi",           # pubblici e privati / solo pubblici / non indicato
    "fatturato_specifico",           # euro, 0 se non richiesto
    "fatturato_globale",             # euro, 0 se non richiesto
    "certificazioni",                # elenco separato da ;
    "soa_categorie",                 # solo lavori
    "criterio",                      # solo prezzo / qualità e prezzo / costo del ciclo di vita
    "peso_prezzo",                   # punti su 100
    "tipo_formula",                  # vedi codebook
    "parametri_formula",             # es. X=0,90 ; alfa=0,5 ; tetto=20%
    "fornitore_uscente_noto",        # si / no
    "note",
    "codificatore",
)


def area(sezione):
    testo = (sezione or "").upper()
    if "SEZIONE REGIONALE" not in testo:
        return None
    for nome, regioni in AREE.items():
        if any(r in testo for r in regioni):
            return nome
    return None


def fascia(importo):
    etichetta = None
    for soglia, nome in FASCE:
        if importo >= soglia:
            etichetta = nome
    return etichetta


def _importo(riga):
    try:
        return float(str(riga.get("importo_lotto", "")).replace(",", "."))
    except ValueError:
        return None


def ammissibile(riga):
    natura = (riga.get("oggetto_principale_contratto") or "").strip().upper()
    scelta = (riga.get("tipo_scelta_contraente") or "").strip().upper()
    importo = _importo(riga)
    if natura not in ("LAVORI", "SERVIZI", "FORNITURE"):
        return False
    if importo is None or fascia(importo) is None:
        return False
    if any(scelta.startswith(s) for s in SENZA_DISCIPLINARE):
        return False
    return area(riga.get("sezione_regionale")) is not None


def estrai(righe, per_strato, quota_doppia, seme):
    strati = defaultdict(list)
    visti = set()
    for r in righe:
        if not ammissibile(r) or r["cig"] in visti:
            continue
        visti.add(r["cig"])
        natura = r["oggetto_principale_contratto"].strip().upper()
        chiave = (natura, fascia(_importo(r)), area(r["sezione_regionale"]))
        strati[chiave].append(r)
    rng = random.Random(seme)
    campione = []
    for chiave in sorted(strati):
        gruppo = sorted(strati[chiave], key=lambda r: r["cig"])
        scelti = gruppo if len(gruppo) <= per_strato else rng.sample(gruppo, per_strato)
        n_doppie = max(1, round(len(scelti) * quota_doppia))
        doppie = set(r["cig"] for r in rng.sample(scelti, n_doppie))
        for r in sorted(scelti, key=lambda r: r["cig"]):
            campione.append({
                "cig": r["cig"],
                "strato": " | ".join(chiave),
                "natura": chiave[0],
                "fascia": chiave[1],
                "area": chiave[2],
                "importo_lotto": _importo(r),
                "oggetto_lotto": r.get("oggetto_lotto", ""),
                "stazione_appaltante": r.get("denominazione_amministrazione_appaltante", ""),
                "peso": len(gruppo) / len(scelti),
                "doppia_codifica": "si" if r["cig"] in doppie else "no",
            })
    return campione


def kappa_cohen(prima, seconda):
    if len(prima) != len(seconda) or not prima:
        raise ValueError("le due codifiche devono avere le stesse gare")
    n = len(prima)
    osservato = sum(a == b for a, b in zip(prima, seconda)) / n
    ca, cb = Counter(prima), Counter(seconda)
    atteso = sum(ca[k] * cb[k] for k in set(ca) | set(cb)) / (n * n)
    return 1.0 if atteso == 1 else (osservato - atteso) / (1 - atteso)


def main():
    ap = argparse.ArgumentParser()
    sub = ap.add_subparsers(dest="cmd", required=True)
    c = sub.add_parser("campione")
    c.add_argument("--cig", required=True); c.add_argument("--out", required=True)
    c.add_argument("--per-strato", type=int, default=5); c.add_argument("--quota-doppia", type=float, default=0.2)
    c.add_argument("--seme", type=int, default=20261215)
    k = sub.add_parser("accordo")
    k.add_argument("--prima", required=True); k.add_argument("--seconda", required=True); k.add_argument("--campo", required=True)
    a = ap.parse_args()

    if a.cmd == "campione":
        with open(a.cig, newline="", encoding="utf-8") as f:
            intestazione = f.readline()
            f.seek(0)
            righe = list(csv.DictReader(f, delimiter=";" if intestazione.count(";") > 1 else ","))
        campione = estrai(righe, a.per_strato, a.quota_doppia, a.seme)
        with open(a.out, "w", newline="", encoding="utf-8") as f:
            w = csv.DictWriter(f, fieldnames=list(campione[0]) + list(CAMPI_SCHEDA))
            w.writeheader()
            for r in campione:
                w.writerow(r)
        strati = len({r["strato"] for r in campione})
        print(f"{len(campione)} gare in {strati} strati, {sum(r['doppia_codifica'] == 'si' for r in campione)} da codificare due volte")
    else:
        def leggi(p):
            with open(p, newline="", encoding="utf-8") as f:
                return {r["cig"]: r[a.campo] for r in csv.DictReader(f)}
        pa, pb = leggi(a.prima), leggi(a.seconda)
        comuni = sorted(set(pa) & set(pb))
        print(f"{a.campo}: kappa di Cohen {kappa_cohen([pa[c] for c in comuni], [pb[c] for c in comuni]):.3f} su {len(comuni)} gare")


if __name__ == "__main__":
    main()
