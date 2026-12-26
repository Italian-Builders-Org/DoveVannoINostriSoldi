#!/usr/bin/env python3
"""Scarica dagli avvisi TED (API pubblica v3) gli avvisi di aggiudicazione con committente italiano
e salva un record compatto per avviso. Nessun dato su persone fisiche: solo campi di procedura.

Uso: python3 ted_concorrenza_fetch.py --out ted_can_ita.jsonl --from 2024-01-01 --to 2026-12-15
"""
import argparse, json, time, urllib.request, datetime as dt

API = "https://api.ted.europa.eu/v3/notices/search"
FIELDS = ["publication-number","publication-date","notice-type","BT-759-LotResult","BT-760-LotResult",
  "BT-142-LotResult","award-criterion-type-lot","award-criterion-number-weight-lot","award-criterion-number-lot",
  "selection-criterion-lot","contract-nature-main-proc","procedure-type","framework-agreement-lot","buyer-legal-type",
  "place-of-performance-subdiv-lot","result-value-notice","result-value-cur-notice","BT-262-Procedure","winner-size","BT-137-Lot"]

def post(payload, tries=5):
    data = json.dumps(payload).encode()
    for i in range(tries):
        try:
            req = urllib.request.Request(API, data=data, headers={"Content-Type": "application/json", "Accept": "application/json"})
            with urllib.request.urlopen(req, timeout=120) as r:
                return json.load(r)
        except Exception as e:
            time.sleep(5 * (i + 1))
            last = e
    raise last

def months(a, b):
    d = a.replace(day=1)
    while d < b:
        n = (d.replace(day=28) + dt.timedelta(days=4)).replace(day=1)
        yield max(d, a), min(n, b)
        d = n

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", required=True)
    ap.add_argument("--from", dest="frm", default="2024-01-01")
    ap.add_argument("--to", default="2026-12-15")
    ap.add_argument("--types", default="can-standard")
    a = ap.parse_args()
    frm = dt.date.fromisoformat(a.frm); to = dt.date.fromisoformat(a.to)
    n_tot = 0
    with open(a.out, "w") as f:
        for s, e in months(frm, to):
            q = f"buyer-country=ITA AND notice-type IN ({a.types}) AND publication-date>={s:%Y%m%d} AND publication-date<{e:%Y%m%d}"
            payload = {"query": q, "fields": FIELDS, "limit": 250, "paginationMode": "ITERATION"}
            got = 0
            while True:
                d = post(payload)
                ns = d.get("notices", [])
                for n in ns:
                    n.pop("links", None)
                    f.write(json.dumps(n, ensure_ascii=False) + "\n")
                got += len(ns)
                tok = d.get("iterationNextToken")
                if not ns or not tok:
                    break
                payload["iterationNextToken"] = tok
                time.sleep(0.3)
            n_tot += got
            print(s, e, got, d.get("totalNoticeCount"), flush=True)
    print("TOTALE", n_tot)

if __name__ == "__main__":
    main()
