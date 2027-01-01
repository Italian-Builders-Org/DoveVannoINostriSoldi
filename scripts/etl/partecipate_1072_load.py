#!/usr/bin/env python3
"""Prepara il caricamento di data/partecipate-pubbliche-1072 nello schema dvns_partecipate.

Scrive un solo file SQL transazionale e ripetibile: svuota le tabelle, le ricarica e si
interrompe con un errore, annullando tutto, se righe o totali non coincidono con i file.
Prima va applicata la migrazione 20261222084432_dvns_partecipate.sql.

Uso:
  python3 scripts/etl/partecipate_1072_load.py --out partecipate.sql
  psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f partecipate.sql
"""
import argparse
import csv
import gzip
import hashlib
import json
from decimal import Decimal
from pathlib import Path

BASE = Path(__file__).resolve().parents[2] / "data/partecipate-pubbliche-1072"
SITO = [Path(__file__).resolve().parents[2] / f"src/data/generated/partecipate-{n}.json" for n in ("societa", "studio")]
SCHEMA = "dvns_partecipate"
NUMERICI = {"anno", "importo_lotto_eur", "importo_aggiudicato_eur"}


def lit(v):
    """Stringa vuota e None diventano null: un importo mancante non è zero."""
    if v is None or v == "":
        return "null"
    if isinstance(v, bool):
        return "true" if v else "false"
    if isinstance(v, (int, float, Decimal)):
        return str(v)
    return "'" + str(v).replace("'", "''") + "'"


def inserisci(tabella, colonne, righe, blocco=500):
    for i in range(0, len(righe), blocco):
        valori = ",\n".join("(" + ", ".join(r) + ")" for r in righe[i:i + blocco])
        yield f"insert into {SCHEMA}.{tabella} ({', '.join(colonne)}) values\n{valori};"


def dati(base=BASE):
    m = json.loads((base / "manifest_fonti.json").read_text(encoding="utf-8"))
    fonti = [[f["url"], f["titolare"], f["titolo"], f["licenza"], str(f["periodo_riferimento"]), f["data_accesso"], f["sha256"]]
             for k, v in m.items() if k.startswith("fonti_") for f in v]
    documenti = [[p.name, hashlib.sha256(p.read_bytes()).hexdigest(), json.dumps(json.loads(p.read_text(encoding="utf-8")), ensure_ascii=False)]
                 for p in sorted(base.glob("*.json")) + SITO]
    perdite = [[s["cf"], int(a), s["denominazione"], v, s["pagamenti_enti_eur"].get(a), a in s["pagamenti_anomali"]]
               for s in json.loads((base / "mef_perdite_ricorrenti_2019_2023.json").read_text(encoding="utf-8"))["societa"]
               for a, v in s["risultati_eur"].items()]
    with gzip.open(base / "anac_consulenze_contratti.csv.gz", "rt", encoding="utf-8", newline="") as f:
        lettore = csv.DictReader(f)
        campi = lettore.fieldnames
        contratti = [[Decimal(r[c]) if c in NUMERICI and r[c] else r[c] for c in campi] for r in lettore]
    return {"fonti": (["url", "titolare", "titolo", "licenza", "periodo", "consultata_il", "sha256"], fonti),
            "documenti": (["nome", "sha256", "contenuto"], documenti),
            "perdite_ricorrenti": (["cf", "anno", "denominazione", "risultato_eur", "pagamenti_enti_eur", "pagamento_anomalo"], perdite),
            "consulenze_contratti": (campi, contratti)}


def sql(tabelle):
    out = ["begin;", "set local standard_conforming_strings = on;"]
    for t in tabelle:
        out.append(f"delete from {SCHEMA}.{t};")
    for t, (colonne, righe) in tabelle.items():
        out += inserisci(t, colonne, [[lit(v) for v in r] for r in righe], 1 if t == "documenti" else 500)
    attesi = {t: len(r) for t, (_, r) in tabelle.items()}
    colonne, righe = tabelle["consulenze_contratti"]
    i = colonne.index("importo_aggiudicato_eur")
    totale = sum((r[i] for r in righe if r[i] != ""), Decimal(0))
    controlli = [f"  if (select count(*) from {SCHEMA}.{t}) <> {n} then raise exception 'righe di {t} diverse da {n}'; end if;" for t, n in attesi.items()]
    controlli.append(f"  if (select sum(importo_aggiudicato_eur) from {SCHEMA}.consulenze_contratti) <> {totale} then raise exception 'totale consulenze diverso'; end if;")
    out.append("do $$ begin\n" + "\n".join(controlli) + "\nend $$;")
    out.append("commit;")
    return "\n\n".join(out) + "\n", attesi, totale


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", required=True, type=Path)
    a = ap.parse_args()
    testo, attesi, totale = sql(dati())
    a.out.write_text(testo, encoding="utf-8")
    print(json.dumps({"righe": attesi, "totale_aggiudicato_eur": str(totale), "byte": len(testo.encode())}))


if __name__ == "__main__":
    main()
