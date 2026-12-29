#!/usr/bin/env python3
"""Sanità: esiti delle cure negli ospedali e persone seguite dai servizi per le dipendenze.

Fonti: Programma nazionale esiti di AGENAS, edizione 2026 con dati 2025; dati aperti del Ministero della Salute.
Scrive sanita-servizi.json. Lo script si ferma se un file cambia hash, se ricoveri ed esiti degli ospedali
non sommano al totale nazionale pubblicato o se i due file sulle dipendenze danno totali diversi.

Uso:
  python3 scripts/etl/sanita_servizi.py --scarica DIR
  python3 scripts/etl/sanita_servizi.py --fonti DIR --out src/data/generated [--righe DIR]
"""
from __future__ import annotations

import argparse
import csv
import hashlib
import io
import json
import time
from collections import Counter
from pathlib import Path
from urllib.request import Request, urlopen

SPEC = Path(__file__).resolve().parent / "specs/sanita-servizi.source.json"
ANNI = tuple(range(2020, 2026))
# La fonte scrive 666 quando non calcola il valore, di solito perché i casi sono pochi.
NON_CALCOLATO = 666.0
INDICATORI = (
    (640, "femore", "Femore operato entro 48 ore", "ricoveri", "alto"),
    (37, "cesarei", "Parti con primo cesareo", "parti", "basso"),
    (620, "infarto", "Morti entro 30 giorni da un infarto", "ricoveri", "basso"),
    (18, "ictus", "Morti entro 30 giorni da un ictus", "ricoveri", "basso"),
    (622, "angioplastica", "Angioplastica entro 90 minuti", "ricoveri", "alto"),
)
# Codice del Ministero, codice NUTS 2 usato dal resto della pagina.
REGIONI = {
    "010": "ITC1", "020": "ITC2", "030": "ITC4", "041": "ITH1", "042": "ITH2", "050": "ITH3", "060": "ITH4", "070": "ITC3", "080": "ITH5", "090": "ITI1", "100": "ITI2",
    "110": "ITI3", "120": "ITI4", "130": "ITF1", "140": "ITF2", "150": "ITF3", "160": "ITF4", "170": "ITF5", "180": "ITF6", "190": "ITG1", "200": "ITG2",
}


class ErroreServizi(ValueError):
    pass


def esigi(ok: bool, che: str) -> None:
    if not ok:
        raise ErroreServizi(che)


def tasso(testo: str) -> float | None:
    v = float(testo)
    if v == NON_CALCOLATO:
        return None
    esigi(0 <= v <= 100, f"percentuale fuori scala: {testo}")
    return v


def indicatore(righe: list[dict], tipi: dict[str, str], strutture: dict[str, dict], regioni: dict[str, str]) -> dict:
    per_tipo = lambda nome: [r for r in righe if tipi[r["type"]["id"]] == nome]
    ospedali, italia = {}, None
    casi = esiti = 0
    for r in per_tipo("OSPEDALIERA_STRU_TIPO_1_2"):
        s, v = strutture[r["struttura"]["id"]], r["valore"]
        esigi(v["anno"] == str(ANNI[-1]), "anno inatteso")
        n, k, adj = int(v["n"]), int(v["esiti"]), tasso(v["tasso_adj"])
        if s["codice"] == "00000001":
            italia = (n, k, float(v["tasso_grezzo"]))
            continue
        esigi(s["codice"][:3] in REGIONI and s["codice"] not in ospedali, f"ospedale inatteso {s['codice']}")
        casi, esiti = casi + n, esiti + k
        sopra = n >= int(v["soglia"])
        esigi(sopra == (adj is not None), f"{s['codice']}: valore assente sopra soglia o presente sotto soglia")
        ospedali[s["codice"]] = [n, adj] if sopra else [None, None]
    esigi(italia is not None and (casi, esiti) == italia[:2], f"gli ospedali non sommano al totale nazionale: {casi}, {esiti}, {italia}")
    serie = [r for r in per_tipo("OSPEDALIERA_STRU_TREND_TIPO_1_2") if strutture[r["struttura"]["id"]]["codice"] == "00000001"]
    esigi(len(serie) == 1, "serie nazionale assente")
    anni = {int(v["anno"]): float(v["tasso_grezzo"]) for v in serie[0]["valore"]}
    esigi(set(ANNI) <= set(anni) and abs(anni[ANNI[-1]] - italia[2]) <= 0.01, "serie nazionale incompleta o diversa dall'ultimo anno")
    risultato = {"casi": italia[0], "italia": [anni[a] for a in ANNI], "ospedali": ospedali}
    territori = {}
    for r in per_tipo("MOR_TREND"):
        codice = regioni[r["regione"]["id"]]
        valori = {int(v["anno"]): tasso(v["tasso_adj"]) for v in r["valore"]}
        n = {int(v["anno"]): int(v["n"]) for v in r["valore"]}
        if codice != "001":
            territori[REGIONI[codice]] = ([valori[a] for a in ANNI], n[ANNI[-1]])
    if territori:
        esigi(set(territori) == set(REGIONI.values()), "Regioni incomplete")
        media = sum(v[-1] * n for v, n in territori.values()) / sum(n for _, n in territori.values())
        esigi(abs(media - italia[2]) < 1, f"la media delle Regioni non corrisponde al valore nazionale: {media:.2f}")
        risultato["regioni"] = {k: v for k, (v, _) in territori.items()}
    return risultato


def tabella(contenuto: bytes) -> tuple[list[str], list[list[str]]]:
    try:
        testo = contenuto.decode("utf-8-sig")
    except UnicodeDecodeError:
        testo = contenuto.decode("cp1252")
    righe = [[c.strip() for c in r] for r in csv.reader(io.StringIO(testo), delimiter=";")]
    return [c.upper() for c in righe[0]], [r for r in righe[1:] if any(r)]


def intero(testo: str) -> int:
    return int(testo) if testo else 0


def dipendenze(anno: int, trattamento: bytes, sostanza: bytes) -> dict:
    h, t = tabella(trattamento)
    nuovi, gia, tot = h.index("NUOVI UTENTI"), h.index("UTENTI RIENTRATI O GIÀ IN CARICO"), h.index("TOTALE")
    regioni, servizi, primi = Counter(), set(), 0
    for r in t:
        if not r[1]:
            esigi(r[2] == "TOTALE", f"riga senza Regione nel {anno}")
            continue
        esigi(r[0] == str(anno) and r[1].zfill(3) in REGIONI, f"riga inattesa nel {anno}")
        esigi(intero(r[nuovi]) + intero(r[gia]) == intero(r[tot]), f"nuovi e già in carico non sommano nel {anno}")
        regioni[r[1].zfill(3)] += intero(r[tot])
        primi += intero(r[nuovi])
        servizi.add((r[1].zfill(3), r[3], r[5]))
    h, s = tabella(sostanza)
    quanti, quale = h.index("UTENTI"), h.index("CATEGORIA SOSTANZA")
    sostanze, controllo = Counter(), Counter()
    for r in s:
        esigi(r[0] == str(anno), f"anno inatteso nel file {anno}")
        sostanze[r[quale]] += intero(r[quanti])
        controllo[r[1].zfill(3)] += intero(r[quanti])
    esigi(+controllo == +regioni, f"i file per trattamento e per sostanza non coincidono nel {anno}")
    return {"totale": sum(regioni.values()), "nuovi": primi, "servizi": len(servizi), "regioni": dict(regioni), "sostanze": dict(sostanze)}


def costruisci(cartella: Path, spec: dict) -> tuple[dict, dict[str, list[dict]]]:
    file = {}
    for f in spec["file"]:
        b = (cartella / f["nome"]).read_bytes()
        esigi(len(b) == f["bytes"] and hashlib.sha256(b).hexdigest() == f["sha256"], f"{f['nome']}: contenuto diverso da quello verificato")
        file[f["nome"]] = b
    leggi = lambda nome: json.loads(file[f"pne-{nome}.json"])["content"]
    tipi = {x["id"]: x["codice"] for x in leggi("valori-types")}
    regioni = {x["id"]: x["codice"] for x in leggi("regioni")}
    comuni = {x["id"]: x["descr"] for x in leggi("comuni")}
    strutture = {x["id"]: {"codice": x["codice"], "nome": " ".join(x["descr"].split()), "comune": comuni.get((x["comune"] or {}).get("id"))} for x in leggi("strutture")}
    ufficiali = {x["codice"]: x["descr"] for x in leggi("indicatori")}
    indicatori, per_ospedale, righe_esiti = [], {}, []
    for k, (codice, chiave, nome, unita, verso) in enumerate(INDICATORI):
        r = indicatore(leggi(str(codice)), tipi, strutture, regioni)
        for o, v in r.pop("ospedali").items():
            per_ospedale.setdefault(o, [0] * len(INDICATORI))[k] = v
            righe_esiti.append({"indicatore": codice, "anno": ANNI[-1], "ospedale": o, "casi": v[0], "valore_corretto": v[1]})
        indicatori.append({"id": chiave, "codice": codice, "nome": nome, "ufficiale": ufficiali[codice], "unita": unita, "verso": verso, **r})
    anagrafe = {s["codice"]: s for s in strutture.values()}
    # Null: the hospital has too few cases. 0: the hospital does not appear for that indicator.
    ospedali = [{"id": c, "nome": anagrafe[c]["nome"], "comune": anagrafe[c]["comune"], "regione": REGIONI[c[:3]], "v": [None if x != 0 and x[0] is None else x for x in v]}
                for c, v in sorted(per_ospedale.items()) if any(x != 0 and x[0] is not None for x in v)]
    anni = [dipendenze(a, file[f"serd-trattamento-{a}.csv"], file[f"serd-sostanza-{a}.csv"]) for a in ANNI]
    nomi = sorted({s for a in anni for s in a["sostanze"]})
    documento = {
        "aggiornato": spec["scaricato"], "fonti": spec["fonti"], "anni": list(ANNI), "indicatori": indicatori, "ospedali": ospedali,
        "dipendenze": {
            "totale": [a["totale"] for a in anni], "nuovi": [a["nuovi"] for a in anni], "servizi": [a["servizi"] for a in anni],
            "sostanze": {s: [a["sostanze"].get(s, 0) for a in anni] for s in nomi},
            "regioni": {REGIONI[c]: [a["regioni"].get(c, 0) for a in anni] for c in REGIONI},
        },
    }
    tabelle = {
        "esiti_ospedali": righe_esiti,
        "esiti_territori": [{"indicatore": i["codice"], "anno": a, "territorio": t, "valore": v[k]} for i in indicatori for t, v in [("IT", i["italia"]), *i.get("regioni", {}).items()] for k, a in enumerate(ANNI)],
        "ospedali": [{k: o[k] for k in ("id", "nome", "comune", "regione")} for o in ospedali],
        "dipendenze": [{"anno": a, "dimensione": d, "voce": v, "persone": n[k]} for k, a in enumerate(ANNI) for d in ("regioni", "sostanze") for v, n in documento["dipendenze"][d].items()],
    }
    return documento, tabelle


def scarica(cartella: Path, spec: dict) -> None:
    cartella.mkdir(parents=True, exist_ok=True)
    for f in spec["file"]:
        with urlopen(Request(f["url"], headers={"User-Agent": "open-data-check/1.0"}), timeout=180) as risposta:
            (cartella / f["nome"]).write_bytes(risposta.read())
        time.sleep(2)


def main() -> None:
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--scarica", type=Path)
    p.add_argument("--fonti", type=Path)
    p.add_argument("--out", type=Path)
    p.add_argument("--righe", type=Path)
    a = p.parse_args()
    spec = json.loads(SPEC.read_text(encoding="utf-8"))
    if a.scarica:
        scarica(a.scarica, spec)
    if a.fonti:
        documento, tabelle = costruisci(a.fonti, spec)
        a.out.mkdir(parents=True, exist_ok=True)
        (a.out / "sanita-servizi.json").write_text(json.dumps(documento, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
        if a.righe:
            a.righe.mkdir(parents=True, exist_ok=True)
            for nome, elenco in tabelle.items():
                with (a.righe / f"{nome}.csv").open("w", encoding="utf-8", newline="") as uscita:
                    w = csv.DictWriter(uscita, fieldnames=list(elenco[0]), lineterminator="\n")
                    w.writeheader()
                    w.writerows(elenco)
        print(json.dumps({k: len(v) for k, v in tabelle.items()}))


if __name__ == "__main__":
    main()
