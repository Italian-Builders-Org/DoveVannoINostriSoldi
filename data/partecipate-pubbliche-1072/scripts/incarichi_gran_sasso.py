#!/usr/bin/env python3
"""Incarichi di consulenza e collaborazione pubblicati da Gran Sasso Acqua (art. 15-bis d.lgs. 33/2013).

Le schede del portale hanno due campi, "Compenso Fisso" e "Importo Compenso", spesso in
disaccordo (15.000 euro nel primo, 0 nel secondo). Uno zero nel secondo campo con il primo
valorizzato è una mancata compilazione, non un incarico gratuito: si usa fisso + variabile e si
segnala il caso. I nomi delle persone non vengono pubblicati.

Uso: python3 -I incarichi_gran_sasso.py --schede sch_GSACQUA.jsonl --elenco 344 --out CARTELLA
"""
import argparse
import collections
import json
import re
from pathlib import Path


def campo(testo, nome):
    m = re.search(r"(?m)^" + re.escape(nome) + r"\n+([^\n]+)", testo)
    return m.group(1).strip() if m else None


def euro(s):
    m = re.fullmatch(r"([\d.]+,\d{2})\s*€", (s or "").replace("\xa0", " ").strip())
    return float(m.group(1).replace(".", "").replace(",", ".")) if m else None


def categoria(oggetto):
    o = oggetto.upper()
    if "RECUPERO CRED" in o:
        return "recupero_crediti"
    if re.search(r"LEGAL|AVVOCAT|DIFESA|IMPUGNAZION|GIUDIZI|RICORSO|CTP|TRIBUNALE|OPPOSIZION|PATROCIN|CONTENZIOS", o):
        return "legale_e_contenzioso"
    if re.search(r"COMUNICAZION|STAMPA", o):
        return "comunicazione"
    return "altro"


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--schede", required=True, type=Path)
    ap.add_argument("--elenco", required=True, type=int, help="schede dichiarate dal portale")
    ap.add_argument("--out", required=True, type=Path)
    a = ap.parse_args()
    visti, righe, oggetti = collections.Counter(), [], []
    for l in a.schede.read_text(encoding="utf-8").splitlines():
        r = json.loads(l)
        t = r["testo"]
        nome, oggetto, atto = campo(t, "Nome e Cognome"), campo(t, "Oggetto Incarico"), campo(t, "Estremi Atto")
        fisso, variabile, importo = (euro(campo(t, k)) for k in ("Compenso Fisso", "Compenso Variabile", "Importo Compenso"))
        assert oggetto and fisso is not None and importo is not None, r["url"]
        compenso = max(round(fisso + (variabile or 0), 2), importo)
        chiave = (nome, oggetto, atto, compenso)
        visti[chiave] += 1
        anno = re.search(r"(20\d\d)\s*$", atto or "")
        righe.append({"id_scheda": int(re.search(r"Detail/(\d+)", r["url"]).group(1)), "atto": atto, "anno_atto": int(anno.group(1)) if anno else None,
                      "oggetto": None, "categoria": categoria(oggetto), "compenso_eur": compenso, "importo_compenso_portale_eur": importo,
                      "campi_discordi": abs(compenso - importo) > 0.005, "ripetizione": visti[chiave] > 1,
                      "scadenza": campo(t, "Scadenza Incarico"), "url": r["url"]})
        oggetti.append(oggetto)
    # Gli oggetti legali citano le parti in causa, spesso persone private: si tiene solo il testo
    # generico, cioè usato in almeno quattro schede; per gli altri resta l'indirizzo della scheda.
    frequenza = collections.Counter(oggetti)
    for r, o in zip(righe, oggetti):
        r["oggetto"] = o if frequenza[o] >= 4 or r["categoria"] in ("comunicazione", "altro") else None
    righe.sort(key=lambda r: r["id_scheda"])
    unici = [r for r in righe if not r["ripetizione"]]

    def per(k):
        g = collections.defaultdict(list)
        for r in unici:
            g[str(r[k])].append(r["compenso_eur"])
        return {x: {"incarichi": len(v), "compenso_eur": round(sum(v), 2)} for x, v in sorted(g.items())}
    doc = {"cf": "00083520668", "denominazione": "Gran Sasso Acqua S.p.A.",
           "fonte": "https://www.pa33.it/GSACQUA/Menu/50/430",
           "avvertenza": "Compensi dichiarati all'incarico, non pagamenti. Molti incarichi di recupero crediti indicano 50 euro, "
                         "probabilmente una tariffa a pratica: la somma è un minimo. Le schede identiche per persona, oggetto, atto e "
                         "compenso sono contate una volta. Persone non nominate: oggetto null = omesso perché può citare le parti in causa.",
           "schede_dichiarate_dal_portale": a.elenco, "schede_lette": len(righe), "ripetizioni": len(righe) - len(unici),
           "schede_con_importo_zero_e_compenso_fisso": sum(r["campi_discordi"] and r["importo_compenso_portale_eur"] == 0 for r in righe),
           "totale": {"incarichi": len(unici), "compenso_eur": round(sum(r["compenso_eur"] for r in unici), 2)},
           "per_categoria": per("categoria"), "per_anno_atto": per("anno_atto"), "incarichi": righe}
    (a.out / "gran_sasso_acqua_incarichi.json").write_text(json.dumps(doc, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print(json.dumps({k: v for k, v in doc.items() if k != "incarichi"}, ensure_ascii=False, indent=1))


if __name__ == "__main__":
    main()
