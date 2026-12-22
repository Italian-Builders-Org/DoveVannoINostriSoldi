#!/usr/bin/env python3
"""Contenzioso e consulenze nei bilanci già censiti, e serie storica di Gran Sasso Acqua.

Ogni cifra è trascritta a mano e accettata solo se compare, insieme alla sua etichetta, su una
riga della pagina indicata del PDF ufficiale (testo estratto con pdftotext -layout).
La pagina è quella del file PDF, non quella stampata.

Uso: python3 -I voci_bilanci.py --testi CARTELLA_TXT --gsa CARTELLA_TXT_GRAN_SASSO --out CARTELLA
"""
import argparse
import hashlib
import json
import re
from pathlib import Path

# scheda, file, pagina, tipo, etichetta sulla riga, valore, valore precedente, unità
M, U = 1000, 1
VOCI = [
    ("atac_roma_2024", "atac_roma_2024", 161, "fondo_contenzioso", "Fondo contenzioso personale", "11.788.308", "8.018.556", U),
    ("atac_roma_2024", "atac_roma_2024", 161, "fondo_contenzioso", "Fondo contenzioso patrimoniale", "14.689.915", "13.609.299", U),
    ("atac_roma_2024", "atac_roma_2024", 161, "fondo_contenzioso", "Fondo spese legali", "769.378", "537.270", U),
    ("atac_roma_2024", "atac_roma_2024", 186, "costo_consulenze", "Consulenze e prestazioni professionali", "8.707.268", "8.709.720", U),
    ("atac_roma_2024", "atac_roma_2024", 186, "di_cui_consulenze", "- consulenze", "438.455", "384.975", U),
    ("atac_roma_2024", "atac_roma_2024", 186, "costo_legale", "Spese legali", "707.118", "678.686", U),
    ("atm_milano_2025", "atm_milano_2025", 454, "fondo_contenzioso", "Fondo vertenze", "76.865", "57.656", M),
    ("tper_bologna_2025", "tper_bologna_2025", 281, "fondo_contenzioso", "Fondo cause di lavoro", "17.887", "15.890", M),
    ("tper_bologna_2025", "tper_bologna_2025", 291, "costo_consulenze", "Consulenze", "3.061", "2.306", M),
    ("amiu_genova_2024", "amiu_genova_2024", 79, "fondo_contenzioso", "Fondo rischi contenziosi", "1.107.300", "1.519.551", U),
    ("amiu_genova_2024", "amiu_genova_2024", 79, "fondo_contenzioso", "Contenzioso INPDAP", "908.291", "1.319.108", U),
    ("amiu_genova_2024", "amiu_genova_2024", 90, "costo_legale", "Spese Legali", "280.314", "234.901", U),
    ("amt_genova_2023", "amt_genova_2023", 45, "costo_legale_e_consulenze", "Spese legali e consulenze", "497.656", "545.690", U),
    ("alia_toscana_2024", "alia_toscana_2024", 41, "costo_legale", "Spese legali e notarili", "492.865", "900.345", U),
    ("abbanoa_sardegna_2024", "abbanoa_sardegna_2024", 42, "fondo_contenzioso", "Fondo Rischi Controversie Legali", "38.284.678", "42.200.114", U),
    ("abbanoa_sardegna_2024", "abbanoa_sardegna_2024", 42, "fondo_contenzioso", "F.Do Rischi Controv Personale", "11.812.330", "11.158.640", U),
    ("abbanoa_sardegna_2024", "abbanoa_sardegna_2024", 42, "fondo_contenzioso", "F.do rischi contenzioso commerciale", "10.243.951", "6.831.254", U),
    ("abc_napoli_2023", "abc_napoli_2023", 40, "fondo_contenzioso", "Fondo contenzioso", "23.000", "26.200", M),
    ("abc_napoli_2023", "abc_napoli_2023", 37, "costo_legale_e_professionale", "prestazioni legali e professionali", "745", "1.248", M),
    ("start_romagna_2025", "start_romagna_2025", 308, "fondo_contenzioso", "Fondo rischi vertenze legali", "3.178.598", None, U),
    ("start_romagna_2025", "start_romagna_2025", 318, "costo_legale", "Consulenze legali e notarili", "588.715", "535.872", U),
    ("trentino_trasporti_2025", "trentino_trasporti_2025", 170, "costo_legale_e_professionale", "Servizi professionali, legali e notarili", "810.239", "608.106", U),
]

GSA = {  # esercizio: file, {voce: (pagina, etichetta, cifra)}
    2020: ("39008", {"valore_produzione_eur": (95, "Totale valore della produzione", "17.097.640"), "risultato_eur": (96, "Utile (perdita) dell'esercizio", "(1.297.528)"),
                     "patrimonio_netto_eur": (92, "Totale patrimonio netto", "82.975.851"), "debiti_totali_eur": (94, "Totale debiti", "19.753.006"), "garanzie_eur": (119, "Garanzie", "1.033.788")}),
    2021: ("40227", {"valore_produzione_eur": (101, "Totale valore della produzione", "17.565.392"), "risultato_eur": (102, "Utile (perdita) dell'esercizio", "(3.893.277)"),
                     "patrimonio_netto_eur": (98, "Totale patrimonio netto", "79.079.991"), "debiti_totali_eur": (100, "Totale debiti", "18.898.583"), "garanzie_eur": (126, "Garanzie", "1.033.788")}),
    2022: ("44195", {"valore_produzione_eur": (98, "Totale valore della produzione", "19.625.391"), "risultato_eur": (99, "Utile (perdita) dell'esercizio", "(1.049.168)"),
                     "patrimonio_netto_eur": (95, "Totale patrimonio netto", "78.203.690"), "debiti_totali_eur": (97, "Totale debiti", "16.977.596"), "garanzie_eur": (133, "Garanzie", "1.033.788")}),
    2023: ("50533", {"valore_produzione_eur": (91, "Totale valore della produzione", "21.846.702"), "risultato_eur": (92, "Utile (perdita) dell'esercizio", "317.361"),
                     "patrimonio_netto_eur": (88, "Totale patrimonio netto", "78.453.799"), "debiti_totali_eur": (90, "Totale debiti", "16.352.750"), "garanzie_eur": (116, "Garanzie", "1.033.788")}),
    2024: ("53023", {"valore_produzione_eur": (85, "Totale valore della produzione", "24.120.154"), "risultato_eur": (86, "Utile (perdita) dell'esercizio", "2.981.901"),
                     "patrimonio_netto_eur": (82, "Totale patrimonio netto", "81.399.022"), "debiti_totali_eur": (84, "Totale debiti", "18.759.004"), "garanzie_eur": (109, "Garanzie", "608.842")}),
    2025: ("58535", {"valore_produzione_eur": (87, "Totale valore della produzione", "27.503.886"), "risultato_eur": (88, "Utile (perdita) dell'esercizio", "2.136.332"),
                     "patrimonio_netto_eur": (84, "Totale patrimonio netto", "83.516.086"), "debiti_totali_eur": (86, "Totale debiti", "18.110.026"), "garanzie_eur": (111, "Garanzie", "608.842")}),
}


def righe(percorso, pagina):
    testo = percorso.read_text(encoding="utf-8", errors="replace").split("\f")[pagina - 1]
    return [re.sub(r"\s+", " ", r).strip() for r in testo.split("\n")]


def trova(percorso, pagina, etichetta, cifre):
    for r in righe(percorso, pagina):
        if etichetta in r and all(re.search(r"(?<![\d.])" + re.escape(c) + r"(?![\d.]*\d)", r) for c in cifre if c):
            return r
    raise AssertionError(f"{percorso.name} p.{pagina}: {etichetta} {cifre} non trovati sulla stessa riga")


def euro(c, moltiplicatore=1):
    if c is None:
        return None
    v = int(re.sub(r"[().]", "", c)) * moltiplicatore
    return -v if c.startswith("(") else v


def main():
    ap = argparse.ArgumentParser()
    for a in ("testi", "gsa", "out"):
        ap.add_argument(f"--{a}", required=True, type=Path)
    a = ap.parse_args()
    voci = [{"scheda": s, "tipo": t, "voce": e.lstrip("- "), "valore_eur": euro(v, u), "valore_anno_precedente_eur": euro(p, u),
             "arrotondato_alle_migliaia": u == M, "pagina_pdf": pag, "riga_del_bilancio": trova(a.testi / f"{f}.txt", pag, e, [v, p])}
            for s, f, pag, t, e, v, p, u in VOCI]
    (a.out / "contenzioso_consulenze_bilanci.json").write_text(json.dumps({
        "avvertenza": "Voci non confrontabili tra società: ogni bilancio raggruppa costi e fondi a modo suo. "
                      "Il valore è quello di chiusura dell'esercizio della scheda, consolidato per ATM e TPER. "
                      "Le società assenti (AMTAB, SMAT) non separano queste voci; GTT, AVM e ATAM non sono state riverificate.",
        "voci": voci}, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    serie = []
    for anno, (n, d) in GSA.items():
        txt = next(a.gsa.glob(f"GSACQUA_{n}_0_*.pdf.txt"))
        pdf = txt.with_suffix("")
        lette = {}
        for k, (pag, e, c) in d.items():
            trova(txt, pag, e, [c.strip("()")])
            lette[k] = {"valore": euro(c), "pagina_pdf": pag}
        serie.append({"esercizio": anno, "voci": lette,
                      "url": f"https://www.pa33.it/GSACQUA/SchedeGeneriche/Detail/{n}/217/466/SchedeGeneriche",
                      "file": pdf.name.split("_0_", 1)[1], "sha256": hashlib.sha256(pdf.read_bytes()).hexdigest()})
    ultimo = next(a.gsa.glob("GSACQUA_58535_0_*.pdf.txt"))
    trova(ultimo, 104, "1.175.210,18 a titolo di risarcimento", [])
    trova(ultimo, 112, "Euro 7.746.814,99", [])
    for n in ("39008", "40227", "44195", "50533", "53023", "58535"):
        t = next(a.gsa.glob(f"GSACQUA_{n}_0_*.pdf.txt")).read_text(errors="replace")
        assert re.search(r"I - Capitale\s+20\.122\.425\s+20\.122\.425", t) and re.search(r"Versamenti a copertura perdite\s+0\s+0", t), n
    (a.out / "gran_sasso_acqua_2020_2025.json").write_text(json.dumps({
        "cf": "00083520668", "denominazione": "Gran Sasso Acqua S.p.A.",
        "sintesi": "In perdita dal 2019 al 2022, in utile dal 2023. Capitale sociale fermo a 20.122.425 euro e nessun versamento dei soci "
                   "a copertura delle perdite in tutti e sei i bilanci: le perdite sono state assorbite dal patrimonio.",
        "contenzioso": {"controparte": "Enel Green Power S.p.A.", "importo_richiesto_eur": 1175210.18, "interessi_richiesti_eur": 11807.09,
                        "accantonamento_eur": 0, "nota": "La società ritiene improbabile la soccombenza e non ha accantonato nulla.", "pagina_pdf": 104, "esercizio": 2025},
        "contributi_pubblici_incassati_2025": {"nota": "Finanziamenti pubblici per investimenti, criterio di cassa. Non sono ripiani di perdite.", "pagina_pdf": 112,
                                               "voci_eur": {"PNRR M2C4 I4.2 riduzione perdite di rete": 7746814.99, "Master Plan collettore Tornimparte": 780606.09,
                                                            "PNRR M2C4 I4.4 fognatura e depurazione": 756000, "Ricostruzione sottoservizi L'Aquila": 3585141.08,
                                                            "Depuratore L'Aquila, Lucoli, Scoppito e Tornimparte": 296538.55}},
        "esercizi": serie}, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print(len(voci), "voci;", len(serie), "esercizi")


if __name__ == "__main__":
    main()
