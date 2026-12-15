#!/usr/bin/env python3
"""Estrae dal Rapporto quadrimestrale ANAC sul mercato dei contratti pubblici (I quadrimestre 2026)
le tabelle sulla partecipazione (3A-3F) e i confronti con il I quadrimestre 2025 (2C.B, 2D),
e controlla che i totali tornino. Input: testo ottenuto con "pdftotext -layout".

Uso: pdftotext -layout rapporto.pdf q1_2026.txt && python3 anac_rapporto_concorrenza.py --txt q1_2026.txt --out anac_q1_2026.json
"""
import argparse, json, re
from pathlib import Path

FONTE = "anac_rapporto_q1_2026"
PERIODO = "2026-Q1"  # gennaio-aprile 2026
NUM = r"[0-9][0-9.]*(?:,[0-9]+)?"

def num(s):
    s = s.strip().replace("%", "")
    if s in ("//", ""): return None
    return float(s.replace(".", "").replace(",", "."))

def section(lines, start_pat, end_pat):
    i = next(k for k, l in enumerate(lines) if re.search(start_pat, l))
    j = next(k for k in range(i + 1, len(lines)) if re.search(end_pat, lines[k]))
    return lines[i:j]

def rows_with(lines, n_min):
    out = []
    for l in lines:
        nums = re.findall(r"(?<![\w])(" + NUM + r"|//)(?![\w])", l)
        if len(nums) >= n_min: out.append((l, nums))
    return out

def main():
    ap = argparse.ArgumentParser(); ap.add_argument("--txt", required=True); ap.add_argument("--out", required=True)
    a = ap.parse_args()
    L = Path(a.txt).read_text(encoding="utf-8").split("\n")
    rows = []
    def add(ind, dim, cat, val, unita, sotto="", periodo=PERIODO, n_base=None, nota=None):
        rows.append({"fonte_id": FONTE, "indicatore": ind, "periodo": periodo, "dimensione": dim, "categoria": cat,
                     "sottocategoria": sotto, "valore": val, "unita": unita, "n_base": n_base, "nota": nota})
    NOTA = "Procedure con dati sui partecipanti in BDNCP, esclusi affidamenti diretti e casi particolari (28.724 CIG, 69,3 mld). Dati provvisori."

    # 3A distribuzione per numero di partecipanti
    s = section(L, r"Tab\. 3A", r"Totale\s+28\.724")
    labels = ["1", "2", "3", "4", "5", "6", "7", "8", ">8"]
    got = []
    for l in s:
        m = re.match(r"^\s*(>8|[1-8])\s+(" + NUM + r")\s+(" + NUM + r")%\s+(" + NUM + r")%", l)
        if m: got.append(m.groups())
    assert [g[0] for g in got] == labels, got
    assert sum(num(g[1]) for g in got) == 28724
    for lab, n, p, c in got:
        add("procedure_per_numero_partecipanti", "numero_partecipanti", lab, num(n), "CIG", n_base=28724, nota=NOTA)
        add("procedure_per_numero_partecipanti_quota", "numero_partecipanti", lab, num(p), "% CIG", n_base=28724, nota=NOTA)
        add("procedure_per_numero_partecipanti_quota_cumulata", "numero_partecipanti", lab, num(c), "% CIG", n_base=28724, nota=NOTA)

    def stat_table(tab, labels, dim, end_pat, ncols=8):
        sec = section(L, r"Tab\. " + tab, end_pat)
        rr = [x for x in rows_with(sec, ncols) if not re.search(r"Tab\.|AUTORIT", x[0])]
        rr = [x for x in rr if "Totale" not in x[0]]
        assert len(rr) == len(labels), (tab, len(rr), [x[0][:40] for x in rr])
        for lab, (_, ns) in zip(labels, rr):
            ns = ns[-ncols:]
            n_cig, pct, n_oe, media, p25, p50, p75, p90 = [num(x) for x in ns]
            for ind, v, u in [("procedure_con_dati_partecipazione", n_cig, "CIG"), ("partecipanti_totali", n_oe, "operatori"),
                              ("partecipanti_media", media, "operatori per procedura"), ("partecipanti_p25", p25, "operatori"),
                              ("partecipanti_mediana", p50, "operatori"), ("partecipanti_p75", p75, "operatori"), ("partecipanti_p90", p90, "operatori")]:
                add(ind, dim, lab, v, u, n_base=int(n_cig), nota=NOTA)
        return rr

    stat_table("3B", ["Aperta", "Competitiva con negoziazione o negoziata con bando", "Negoziata senza bando", "Ristretta",
                      "Partenariato per l'innovazione", "Dialogo competitivo", "Altro"], "procedura", r"Tab\. 3C")
    stat_table("3C", ["Lavori", "Servizi", "Forniture"], "natura", r"Tab\. 3D")
    # 3D: mercato x procedura (la colonna media e' senza intestazione separata)
    sec = section(L, r"Tab\. 3D", r"Tab\. 3E")
    rr = [x for x in rows_with(sec, 7) if not re.search(r"Tab\.|AUTORIT|^Totale\s", x[0].strip()) and "Totale" not in x[0]]
    labs = [("Lavori", "Aperta"), ("Lavori", "Ristrette e negoziate"), ("Servizi e forniture", "Aperta"), ("Servizi e forniture", "Ristrette e negoziate")]
    assert len(rr) == 4, [x[0] for x in rr]
    for (merc, proc), (_, ns) in zip(labs, rr):
        ns = ns[-8:]
        n_cig, pct, n_oe, media, p25, p50, p75, p90 = [num(x) for x in ns]
        for ind, v, u in [("procedure_con_dati_partecipazione", n_cig, "CIG"), ("partecipanti_media", media, "operatori per procedura"),
                          ("partecipanti_mediana", p50, "operatori"), ("partecipanti_p90", p90, "operatori")]:
            add(ind, "mercato_procedura", merc, v, u, sotto=proc, n_base=int(n_cig), nota=NOTA)
    # 3E e 3F: media partecipanti per mercato, procedura e classe di importo / area
    def mean_table(tab, end_pat, dim, labels):
        sec = section(L, r"Tab\. " + tab, end_pat)
        rr = [x for x in rows_with(sec, 6) if not re.search(r"Tab\.|AUTORIT", x[0]) and not x[0].strip().startswith("Totale")]
        assert len(rr) == len(labels), (tab, len(rr))
        for (proc, lab), (_, ns) in zip(labels, rr):
            ns = ns[-6:]
            nl, pl, ml, ns_, ps, ms = [num(x) for x in ns]
            add("procedure_con_dati_partecipazione", dim, lab, nl, "CIG", sotto=f"Lavori, {proc}", n_base=None if nl is None else int(nl), nota=NOTA)
            add("partecipanti_media", dim, lab, ml, "operatori per procedura", sotto=f"Lavori, {proc}", n_base=None if nl is None else int(nl), nota=NOTA)
            add("procedure_con_dati_partecipazione", dim, lab, ns_, "CIG", sotto=f"Servizi e forniture, {proc}", n_base=None if ns_ is None else int(ns_), nota=NOTA)
            add("partecipanti_media", dim, lab, ms, "operatori per procedura", sotto=f"Servizi e forniture, {proc}", n_base=None if ns_ is None else int(ns_), nota=NOTA)
    cl = ["40-150 mila", "150 mila-1 mln", "1-5 mln", "5-25 mln", ">= 25 mln"]
    mean_table("3E", r"Tab\. 3F|Nelle procedure aperte, si registra", "classe_importo", [("Aperta", c) for c in cl] + [("Ristrette e negoziate", c) for c in cl])
    ar = ["Nord Ovest", "Nord Est", "Centro", "Sud e Isole", "n.c."]
    if not any(re.search(r"Tab\. 3F", l) for l in L):
        raise SystemExit("Tab. 3F non trovata nel testo del rapporto")
    mean_table("3F", r"^\s*Totale\s+7\.415.*$", "area", [("Aperta", c) for c in ar] + [("Ristrette e negoziate", c) for c in ar])

    # 2C.B e 2D: domanda gen-apr 2025 vs gen-apr 2026 (procedure >= 40 mila euro)
    NOTA2 = "Procedure di importo pari o superiore a 40.000 euro pubblicate tra gennaio e aprile."
    sec = section(L, r"Tabella 2C\.B", r"La tabella 2D")
    bands = ["40-150 mila", "150 mila-1 mln", "1-5 mln", "5-25 mln", ">= 25 mln", "Totale"]
    seq = []
    for l, ns in rows_with(sec, 6):
        if re.search(r"Tabella", l): continue
        seq.append(ns[-6:])
    assert len(seq) == 19, len(seq)
    for i, natura in enumerate(["Forniture", "Lavori", "Servizi"]):
        for j, b in enumerate(bands):
            c25, c26, dc, v25, v26, dv = seq[i * 6 + j]
            add("procedure_avviate", "natura_fascia", natura, num(c25), "CIG", sotto=b, periodo="2025-Q1", nota=NOTA2)
            add("procedure_avviate", "natura_fascia", natura, num(c26), "CIG", sotto=b, periodo="2026-Q1", nota=NOTA2)
            add("valore_procedure_avviate", "natura_fascia", natura, num(v25), "euro", sotto=b, periodo="2025-Q1", nota=NOTA2)
            add("valore_procedure_avviate", "natura_fascia", natura, num(v26), "euro", sotto=b, periodo="2026-Q1", nota=NOTA2)
    c25, c26, dc, v25, v26, dv = seq[18]
    assert num(c26) == 96936 and num(v26) == 109843604833
    for p, c, v in [("2025-Q1", c25, v25), ("2026-Q1", c26, v26)]:
        add("procedure_avviate", "totale", "Tutte", num(c), "CIG", periodo=p, nota=NOTA2)
        add("valore_procedure_avviate", "totale", "Tutte", num(v), "euro", periodo=p, nota=NOTA2)
    sec = section(L, r"Tabella 2D", r"^\s*Totale\s+94\.220")
    labs = ["Aperta", "Ristretta", "Negoziata senza bando", "Competitiva con negoziazione o negoziata con bando", "Affidamento diretto", "Altra procedura"]
    seq = [ns[-6:] for l, ns in rows_with(sec + [""], 6) if "Tabella" not in l]
    assert len(seq) == 6, len(seq)
    for lab, (c25, c26, dc, v25, v26, dv) in zip(labs, seq):
        add("procedure_avviate", "procedura", lab, num(c25), "CIG", periodo="2025-Q1", nota=NOTA2)
        add("procedure_avviate", "procedura", lab, num(c26), "CIG", periodo="2026-Q1", nota=NOTA2)
        add("valore_procedure_avviate", "procedura", lab, num(v25), "euro", periodo="2025-Q1", nota=NOTA2)
        add("valore_procedure_avviate", "procedura", lab, num(v26), "euro", periodo="2026-Q1", nota=NOTA2)
    with open(a.out, "w", encoding="utf-8") as f:
        json.dump(rows, f, ensure_ascii=False, indent=1)
    print("righe", len(rows))

if __name__ == "__main__":
    main()
