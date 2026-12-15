#!/usr/bin/env python3
"""Scarica dai bandi TED (API pubblica v3) con committente italiano i criteri di selezione
(requisiti di partecipazione dichiarati nel bando, campo eForms BT-747/BT-750) e salva un record per bando.
Serve a stimare quanto spesso i bandi chiedono esperienza pregressa o fatturato specifico.

Uso: python3 ted_requisiti_fetch.py --out ted_cn_ita_requisiti.jsonl --from 2025-01-01 --to 2026-01-01
"""
import argparse, json, time, datetime as dt, urllib.request

API = "https://api.ted.europa.eu/v3/notices/search"
FIELDS = ["publication-number","publication-date","notice-type","selection-criterion-lot","selection-criterion-description-lot",
  "selection-criterion-used-lot","contract-nature-main-proc","procedure-type","buyer-legal-type","BT-137-Lot",
  "award-criterion-type-lot","award-criterion-number-lot","award-criterion-number-weight-lot","estimated-value-proc","estimated-value-lot"]

def post(payload, tries=5):
    data = json.dumps(payload).encode()
    last = None
    for i in range(tries):
        try:
            req = urllib.request.Request(API, data=data, headers={"Content-Type": "application/json"})
            with urllib.request.urlopen(req, timeout=120) as r:
                return json.load(r)
        except Exception as e:
            last = e; time.sleep(5 * (i + 1))
    raise RuntimeError(f"TED non raggiungibile dopo {tries} tentativi") from last

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", required=True)
    ap.add_argument("--from", dest="frm", default="2025-01-01")
    ap.add_argument("--to", default="2026-01-01")
    a = ap.parse_args()
    d0 = dt.date.fromisoformat(a.frm); end = dt.date.fromisoformat(a.to)
    with open(a.out, "w") as f:
        while d0 < end:
            d1 = min((d0.replace(day=28) + dt.timedelta(days=4)).replace(day=1), end)
            q = f"buyer-country=ITA AND notice-type=cn-standard AND publication-date>={d0:%Y%m%d} AND publication-date<{d1:%Y%m%d}"
            p = {"query": q, "fields": FIELDS, "limit": 250, "paginationMode": "ITERATION"}
            got = 0
            while True:
                d = post(p)
                ns = d.get("notices", [])
                for n in ns:
                    n.pop("links", None)
                    descr = n.get("selection-criterion-description-lot")
                    if isinstance(descr, dict):
                        n["selection-criterion-description-lot"] = {k: [s[:4000] for s in v] for k, v in descr.items() if k == "ita"}
                    f.write(json.dumps(n, ensure_ascii=False) + "\n")
                got += len(ns)
                tok = d.get("iterationNextToken")
                if not ns or not tok: break
                p["iterationNextToken"] = tok; time.sleep(0.3)
            print(d0, d1, got, flush=True)
            d0 = d1

if __name__ == "__main__":
    main()
