#!/usr/bin/env python3
"""Prepara il caricamento dei dati sulla concorrenza negli appalti nello schema privato
dvns_appalti_concorrenza. Legge la specifica delle fonti e gli indicatori prodotti da
anac_rapporto_concorrenza.py e ted_concorrenza_aggregate.py, controlla la coerenza e scrive
un file SQL idempotente (upsert) da eseguire con un ruolo che può scrivere nello schema.

Uso:
  python3 appalti_concorrenza_load.py --spec specs/appalti-concorrenza.source.json \
     --anac anac_q1_2026.json --ted ted_indicatori.json --sql seed.sql --summary summary.json
"""
import argparse, json, math
from pathlib import Path
from collections import Counter

def lit(v):
    if v is None: return "null"
    if isinstance(v, bool): return "true" if v else "false"
    if isinstance(v, (int, float)):
        if isinstance(v, float) and (math.isnan(v) or math.isinf(v)): return "null"
        return repr(round(v, 6)) if isinstance(v, float) else str(v)
    return "'" + str(v).replace("'", "''") + "'"

def read_json(path):
    with open(path, encoding="utf-8") as f:
        return json.load(f)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--spec", required=True); ap.add_argument("--anac", required=True); ap.add_argument("--ted", required=True)
    ap.add_argument("--sql", required=True); ap.add_argument("--summary", required=True); ap.add_argument("--chunk", type=int, default=400)
    a = ap.parse_args()
    spec, anac = read_json(a.spec), read_json(a.anac)
    ted = read_json(a.ted)["righe"]
    rows = anac + ted + spec["indicatori_manuali"]
    fonti_ids = {f["id"] for f in spec["fonti"]}
    keys = Counter((r["fonte_id"], r["indicatore"], r["periodo"], r["dimensione"], r["categoria"], r.get("sottocategoria") or "") for r in rows)
    dup = [k for k, c in keys.items() if c > 1]
    assert not dup, dup[:5]
    assert all(r["fonte_id"] in fonti_ids for r in rows)
    usate = {r["fonte_id"] for r in rows}
    stmts = []
    cols = "id, nome, ente, url, url_documento, licenza, licenza_url, periodo, copertura, lacune, consultata_il, caricata"
    vals = ",\n".join("(" + ", ".join(lit(x) for x in [f["id"], f["nome"], f["ente"], f["url"], f.get("url_documento"), f["licenza"], f.get("licenza_url"),
            f["periodo"], f["copertura"], f["lacune"], spec["consultataIl"], f["id"] in usate]) + ")" for f in spec["fonti"])
    stmts.append(f"insert into dvns_appalti_concorrenza.fonti ({cols}) values\n{vals}\non conflict (id) do update set " +
                 ", ".join(f"{c} = excluded.{c}" for c in cols.split(", ")[1:]) + ";")
    for i in range(0, len(rows), a.chunk):
        part = rows[i:i + a.chunk]
        vals = ",\n".join("(" + ", ".join(lit(x) for x in [r["fonte_id"], r["indicatore"], r["periodo"], r["dimensione"], r["categoria"],
                r.get("sottocategoria") or "", r["valore"], r["unita"], r.get("n_base"), r.get("nota")]) + ")" for r in part)
        stmts.append("insert into dvns_appalti_concorrenza.indicatori (fonte_id, indicatore, periodo, dimensione, categoria, sottocategoria, valore, unita, n_base, nota) values\n"
                     + vals + "\non conflict on constraint indicatori_chiave do update set valore = excluded.valore, unita = excluded.unita, n_base = excluded.n_base, nota = excluded.nota, caricato_il = now();")
    dcols = ["id", "ordine", "tema", "domanda", "dati_disponibili", "lacune", "metodo_proposto"]
    vals = ",\n".join("(" + ", ".join(lit(d[c]) for c in dcols) + ")" for d in spec["domande_ricerca"])
    stmts.append(f"insert into dvns_appalti_concorrenza.domande_ricerca ({', '.join(dcols)}) values\n{vals}\non conflict (id) do update set " +
                 ", ".join(f"{c} = excluded.{c}" for c in dcols[1:]) + ";")
    Path(a.sql).write_text("\n\n-- statement --\n".join(stmts) + "\n", encoding="utf-8")
    summary = {"fonti": len(spec["fonti"]), "fonti_con_dati": sorted(usate), "indicatori": len(rows),
               "indicatori_per_fonte": dict(Counter(r["fonte_id"] for r in rows)), "domande_ricerca": len(spec["domande_ricerca"]),
               "statements": len(stmts)}
    with open(a.summary, "w", encoding="utf-8") as f:
        json.dump(summary, f, ensure_ascii=False, indent=1)
    print(json.dumps(summary, ensure_ascii=False))

if __name__ == "__main__":
    main()
