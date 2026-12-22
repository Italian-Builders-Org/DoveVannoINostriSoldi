#!/usr/bin/env python3
"""Societa in perdita in almeno 4 esercizi su 5 (2019-2023), sul perimetro della
Tabella III.7 del Rapporto MEF dati 2023. Si ferma se i conteggi non coincidono.

Uso: mef_perdite_ricorrenti.py CSV_2019 CSV_2020 CSV_2021 CSV_2022 CSV_2023
"""
import csv
import hashlib
import io
import json
import sys
from collections import Counter, defaultdict
from decimal import Decimal
from pathlib import Path

ANNI = range(2019, 2024)
# Importi alla fonte non plausibili: conservati, ma da escludere da somme e classifiche.
PAGAMENTI_ANOMALI = {("02371820792", 2022): "Catanzaro Servizi: 6,23 miliardi in un solo anno, nessun importo negli altri quattro"}
OUT = Path(__file__).resolve().parent.parent / "mef_perdite_ricorrenti_2019_2023.json"
SHA_2023 = "c3c29c9d982879248e5f8dfa49b5cf6b63f6703e8839245ed017afe2dd278d2b"
UFFICIALE = {"societa": 2833, "partecipazioni": 26491, "per_esercizi_in_perdita": [1705, 513, 257, 162, 106, 90]}


def leggi(path):
    raw = Path(path).read_bytes()
    righe = list(csv.DictReader(io.StringIO(raw.decode("cp1252")), delimiter=";"))
    return righe, hashlib.sha256(raw).hexdigest()


def num(testo):
    testo = (testo or "").strip()
    return Decimal(testo.replace(".", "").replace(",", ".") if "," in testo else testo) if testo else None


def cf(testo):
    return (testo or "").strip().strip("[]").strip()


def nel_perimetro(r):
    return (
        r["Esito della ricognizione"].strip() != ""
        and r["Partecipata Forma Giuridica"] != "Società estera"
        and r["Società controllata da una quotata"] != "SI"
        and r["Società controllata da una quotata dichiarata"] != "SI"
        and int(r["Partecipata Anno di costituzione"]) < 2019
        and all(r[f"Partecipata bilancio di esercizio {a} approvato"] == "SI" for a in ANNI)
    )


def euro(valore):
    return None if valore is None else int(valore) if valore == int(valore) else float(valore)


def main(percorsi):
    if len(percorsi) != 5:
        raise SystemExit(__doc__)
    pagamenti = defaultdict(dict)
    hashes = {}
    for anno, percorso in zip(ANNI, percorsi):
        righe, hashes[str(anno)] = leggi(percorso)
        for r in righe:
            voci = [num(r[f"Totale oneri - Importo pagato c/{c}"]) for c in ("residui", "competenza")]
            if any(v is not None for v in voci):
                k = cf(r["Partecipata Codice Fiscale"])
                pagamenti[k][anno] = pagamenti[k].get(anno, 0) + sum(v or 0 for v in voci)
    if hashes["2023"] != SHA_2023:
        raise SystemExit("Il CSV 2023 non e quello verificato")

    base = [r for r in righe if nel_perimetro(r)]
    societa = {}
    esiti = defaultdict(Counter)
    for r in base:
        k = cf(r["Partecipata Codice Fiscale"])
        societa[k] = r
        esiti[k][r["Esito della ricognizione"]] += 1
    risultati = {k: [num(r[f"Risultato d'esercizio {a}"]) for a in ANNI] for k, r in societa.items()}
    perdite = {k: sum(v < 0 for v in vs) for k, vs in risultati.items()}
    conteggi = Counter(perdite.values())
    ottenuto = {"societa": len(societa), "partecipazioni": len(base), "per_esercizi_in_perdita": [conteggi[i] for i in range(6)]}
    if ottenuto != UFFICIALE:
        raise SystemExit(f"Riconciliazione fallita: {ottenuto} contro {UFFICIALE}")

    elenco = []
    for k in sorted((k for k in societa if perdite[k] >= 4), key=lambda k: (sum(risultati[k]), k)):
        r = societa[k]
        elenco.append({
            "cf": k,
            "denominazione": r["Partecipata Denominazione"].strip().strip("'"),
            "regione": r["Partecipata Regione Sede"],
            "ateco": r["Partecipata Divisione ATECO"],
            "stato_giuridico": r["Partecipata Stato Giuridico"],
            "esercizi_in_perdita": perdite[k],
            "risultati_eur": {str(a): euro(v) for a, v in zip(ANNI, risultati[k])},
            "somma_risultati_eur": euro(sum(risultati[k])),
            "patrimonio_netto_2023_eur": euro(num(r["Partecipata Patrimonio Netto - CO.E.P."])),
            "pagamenti_enti_eur": {str(a): euro(pagamenti[k].get(a)) for a in ANNI},
            "pagamenti_anomali": {str(a): m for (c, a), m in PAGAMENTI_ANOMALI.items() if c == k},
            "esiti_ricognizione_2023": dict(esiti[k]),
        })
    OUT.write_text(json.dumps({
        "fonte": "MEF, Dipartimento dell'Economia, open data partecipazioni (CC BY 4.0)",
        "sha256_csv": hashes,
        "riconciliazione_tabella_III_7": ottenuto,
        "avvertenze": [
            "I pagamenti degli enti sono un totale unico dichiarato dalle amministrazioni: comprendono anche corrispettivi per servizi e non misurano ripiani o ricapitalizzazioni.",
            "null indica campo vuoto alla fonte, non zero.",
            "Gli importi annuali dei pagamenti sono dichiarazioni non corrette: valori anomali vanno verificati sul rendiconto dell'ente.",
        ],
        "societa": elenco,
    }, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"Riconciliato: {ottenuto}; {len(elenco)} societa")


if __name__ == "__main__":
    main(sys.argv[1:])
