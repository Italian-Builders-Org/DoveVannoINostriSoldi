#!/usr/bin/env python3
"""Sanità: spesa, conti delle Regioni, spesa dei cittadini, attese, personale e confronto europeo.

Fonti: tavole del Rapporto n. 13 della Ragioneria generale dello Stato, Eurostat, OCSE.
Scrive sanita.json con gli importi in centesimi di euro. Lo script si ferma se un file cambia hash,
se una tavola cambia etichette, se le Regioni non sommano al totale nazionale o se le componenti
della spesa non sommano alla spesa complessiva.

Uso:
  python3 scripts/etl/sanita.py --scarica DIR
  python3 scripts/etl/sanita.py --fonti DIR --out src/data/generated [--righe DIR]
"""
from __future__ import annotations

import argparse
import csv
import hashlib
import io
import itertools
import json
import re
import time
import zipfile
from decimal import ROUND_HALF_UP, Decimal
from pathlib import Path
from urllib.request import Request, urlopen
from xml.etree import ElementTree

SPEC = Path(__file__).resolve().parent / "specs/sanita.source.json"
ANNI = tuple(range(2016, 2026))
MILIONE, MILIARDO = 100_000_000, 100_000_000_000
X = "{http://schemas.openxmlformats.org/spreadsheetml/2006/main}"
REL = "{http://schemas.openxmlformats.org/officeDocument/2006/relationships}id"

# Nome nella tavola, nome mostrato, codice NUTS 2, codice della mappa.
REGIONI = (
    ("Piemonte", "Piemonte", "ITC1", "01"), ("Valle d'Aosta", "Valle d'Aosta", "ITC2", "02"), ("Lombardia", "Lombardia", "ITC4", "03"),
    ("Provincia autonoma di Bolzano", "Bolzano", "ITH1", "041"), ("Provincia autonoma di Trento", "Trento", "ITH2", "042"),
    ("Veneto", "Veneto", "ITH3", "05"), ("Friuli Venezia Giulia", "Friuli-Venezia Giulia", "ITH4", "06"), ("Liguria", "Liguria", "ITC3", "07"),
    ("Emilia Romagna", "Emilia-Romagna", "ITH5", "08"), ("Toscana", "Toscana", "ITI1", "09"), ("Umbria", "Umbria", "ITI2", "10"),
    ("Marche", "Marche", "ITI3", "11"), ("Lazio", "Lazio", "ITI4", "12"), ("Abruzzo", "Abruzzo", "ITF1", "13"), ("Molise", "Molise", "ITF2", "14"),
    ("Campania", "Campania", "ITF3", "15"), ("Puglia", "Puglia", "ITF4", "16"), ("Basilicata", "Basilicata", "ITF5", "17"),
    ("Calabria", "Calabria", "ITF6", "18"), ("Sicilia", "Sicilia", "ITG1", "19"), ("Sardegna", "Sardegna", "ITG2", "20"),
)
# Tavole regionali: chiave, foglio, testo che il titolo deve contenere.
TAVOLE_REGIONALI = (
    ("spesa", "Tab 1.3", "spesa sanitaria corrente"), ("risultato", "Tab 1.4", "risultati d'esercizio"), ("finanziamento", "Tab 1.5", "finanziamento"),
    ("personale", "Tab 1.7", "lavoro dipendente"), ("farmaci", "Tab 1.9", "prodotti farmaceutici"), ("beniServizi", "Tab 1.11", "consumi intermedi"),
    ("farmacie", "Tab 1.13", "farmaceutica convenzionata"), ("medicinaBase", "Tab 1.15", "medico-generica"), ("privati", "Tab 1.17", "altre prestazioni"),
)
COMPONENTI = (("personale", "Redditi da lavoro dipendente"), ("beniServizi", "Consumi intermedi"), ("privati", "- Altre prestazioni sociali"),
              ("farmacie", "- Farmaceutica convenzionata"), ("medicinaBase", "- Assistenza medico-generica"), ("altro", "Altre componenti"))
EROGATORI = (("farmacie", "Farmacie pubbliche e private"), ("autorizzate", "Strutture autorizzate"), ("accreditate", "Strutture private accreditate"),
             ("dentisti", "- Odontoiatri"), ("medici", "- Medici"), ("pubbliche", "Strutture pubbliche"), ("ottici", "- Ottici"))
INTERVENTI = {
    "CM131_138": ("cataratta", "Cataratta"), "CM8151_8153": ("anca", "Protesi dell'anca"), "CM8154": ("ginocchio", "Protesi del ginocchio"),
    "CM603_606": ("prostata", "Prostata (resezione)"), "CM683_687_689": ("isterectomia", "Isterectomia"), "CM361": ("bypass", "Bypass coronarico"),
    "CM36_TRS": ("angioplastica", "Angioplastica coronarica"),
}
PAESI = {"AT": "Austria", "BE": "Belgio", "BG": "Bulgaria", "CY": "Cipro", "CZ": "Cechia", "DE": "Germania", "DK": "Danimarca", "EE": "Estonia",
         "EL": "Grecia", "ES": "Spagna", "FI": "Finlandia", "FR": "Francia", "HR": "Croazia", "HU": "Ungheria", "IE": "Irlanda", "IT": "Italia",
         "LT": "Lituania", "LU": "Lussemburgo", "LV": "Lettonia", "MT": "Malta", "NL": "Paesi Bassi", "PL": "Polonia", "PT": "Portogallo",
         "RO": "Romania", "SE": "Svezia", "SI": "Slovenia", "SK": "Slovacchia"}


class ErroreSanita(ValueError):
    pass


def esigi(condizione: object, messaggio: str) -> None:
    if not condizione:
        raise ErroreSanita(f"Sanità: {messaggio}")


def centesimi(valore: object, unita: int) -> int:
    esigi(isinstance(valore, float), f"importo non numerico: {valore!r}")
    return int((Decimal(repr(valore)) * unita).quantize(Decimal(1), ROUND_HALF_UP))


def piatto(testo: object) -> str:
    return re.sub(r"\s+", " ", str(testo)).strip()


def fogli(dati: bytes) -> dict[str, dict[int, dict[str, object]]]:
    """Celle piene di ogni foglio. openpyxl non termina su questo file: un foglio dichiara righe vuote fino al limite."""
    z = zipfile.ZipFile(io.BytesIO(dati))
    condivise = ["".join(t.text or "" for t in si.iter(X + "t")) for si in ElementTree.fromstring(z.read("xl/sharedStrings.xml"))]
    percorsi = {r.get("Id"): r.get("Target") for r in ElementTree.fromstring(z.read("xl/_rels/workbook.xml.rels"))}
    esito = {}
    for foglio in ElementTree.fromstring(z.read("xl/workbook.xml")).iter(X + "sheet"):
        righe: dict[int, dict[str, object]] = {}
        nome = "xl/" + percorsi[foglio.get(REL)].lstrip("/").removeprefix("xl/")
        for c in ElementTree.fromstring(z.read(nome)).iter(X + "c"):
            v, i = c.find(X + "v"), c.find(X + "is")
            valore: object = None
            if c.get("t") == "s" and v is not None:
                valore = condivise[int(v.text)]
            elif i is not None:
                valore = "".join(t.text or "" for t in i.iter(X + "t"))
            elif v is not None and v.text:
                valore = v.text if c.get("t") in ("str", "e") else float(v.text)
            if valore is None or (isinstance(valore, str) and not valore.strip()):
                continue
            colonna, riga = re.match(r"([A-Z]+)(\d+)", c.get("r")).groups()
            righe.setdefault(int(riga), {})[colonna] = valore
        esito[piatto(foglio.get("name")).replace("Tab. ", "Tab ")] = righe
    return esito


def titolo(foglio: dict) -> str:
    return piatto(next(r["B"] for _, r in sorted(foglio.items()) if "B" in r))


def anni_di(riga: dict, colonne: str) -> list[int]:
    return [int(re.match(r"\d{4}", str(riga[c]))[0]) for c in colonne]


def riga_di(foglio: dict, inizio: str, da: int = 1, a: int = 99) -> dict:
    trovate = [r for n, r in sorted(foglio.items()) if da <= n <= a and piatto(r.get("B", "")).startswith(inizio)]
    esigi(len(trovate) == 1, f"riga {inizio!r}: attesa una, trovate {len(trovate)}")
    return trovate[0]


def tavola_regionale(foglio: dict, testo: str) -> tuple[dict[str, list[int]], list[int]]:
    esigi(testo in titolo(foglio).lower(), f"tavola inattesa: {titolo(foglio)[:120]}")
    esigi(anni_di(foglio[3], "CDEFGHIJKL") == list(ANNI), "anni inattesi")
    regioni = {}
    for n, (nome, _, nuts, _) in enumerate(REGIONI, 4):
        esigi(piatto(foglio[n]["B"]).rstrip(" *") == nome, f"riga {n}: atteso {nome}, trovato {foglio[n]['B']!r}")
        regioni[nuts] = [centesimi(foglio[n][c], MILIONE) for c in "CDEFGHIJKL"]
    esigi(piatto(foglio[25]["B"]).upper().startswith("ITALIA"), "manca il totale nazionale")
    italia = [centesimi(foglio[25][c], MILIONE) for c in "CDEFGHIJKL"]
    for i, anno in enumerate(ANNI):
        esigi(abs(sum(v[i] for v in regioni.values()) - italia[i]) <= len(REGIONI), f"{titolo(foglio)[:40]} {anno}: le Regioni non sommano al totale")
    return regioni, italia


def ragioneria(dati: bytes) -> dict:
    t = fogli(dati)
    f = t["Tab 1.1"]
    esigi(anni_di(f[3], "CDEFGHIJKL") == list(ANNI), "Tab 1.1: anni inattesi")
    serie = lambda r: [centesimi(r[c], MILIONE) for c in "CDEFGHIJKL"]  # noqa: E731
    nazionale = {"finanziamento": serie(riga_di(f, "Finanziamento ordinario")), "spesa": serie(riga_di(f, "Spesa sanitaria corrente")), "pil": serie(riga_di(f, "Prodotto interno lordo"))}
    g = t["Tab 1.2"]
    componenti = {k: serie(riga_di(g, inizio, 5, 12)) for k, inizio in COMPONENTI}
    totale = serie(riga_di(g, "Spesa sanitaria corrente", 5, 12))
    esigi(totale == nazionale["spesa"], "Tab 1.1 e 1.2 danno spese diverse")
    for i, anno in enumerate(ANNI):
        # The source publishes whole millions: components can differ from the total by their rounding.
        esigi(abs(sum(v[i] for v in componenti.values()) - totale[i]) <= 2 * MILIONE, f"componenti {anno} diverse dal totale")
    regionali, italia = {}, {}
    for chiave, foglio, testo in TAVOLE_REGIONALI:
        regionali[chiave], italia[chiave] = tavola_regionale(t[foglio], testo)
    return {"nazionale": nazionale, "componenti": componenti, "regionali": regionali, "italia": italia, "cittadini": cittadini(t), "ticket": ticket(t["Tab 4.12"]), "ricette": ricette(t["Tab 4.5"])}


def cittadini(t: dict) -> dict:
    f = t["Tab 4.14"]
    esigi("precompilata" in titolo(f) and anni_di(f[4], "CDEFGHIJKL") == list(ANNI), "Tab 4.14 inattesa")
    serie = lambda r: [centesimi(r[c], MILIARDO) for c in "CDEFGHIJKL"]  # noqa: E731
    fine = next(n for n, r in sorted(f.items()) if piatto(r.get("B", "")) == "Totale")
    totale = serie(f[fine])
    # Two rows are subtotals of the ones that follow them: the others add up to the total.
    dettaglio = [(piatto(f[n]["B"]), serie({c: f[n].get(c, 0.0) for c in "CDEFGHIJKL"})) for n in range(5, fine) if not piatto(f[n]["B"]).startswith(("Medici chi", "Altri operatori"))]
    for i, anno in enumerate(ANNI):
        esigi(abs(sum(v[i] for _, v in dettaglio) - totale[i]) <= 100_000, f"spesa dei cittadini {anno}: voci diverse dal totale")
    mostrate = {}
    for chiave, inizio in EROGATORI:
        trovate = [v for nome, v in dettaglio if nome == inizio]
        esigi(len(trovate) == 1, f"Tab 4.14: voce {inizio!r} assente")
        mostrate[chiave] = trovate[0]
    mostrate["altro"] = [totale[i] - sum(v[i] for v in mostrate.values()) for i in range(len(ANNI))]
    esigi(min(mostrate["altro"]) >= 0, "Tab 4.14: residuo negativo")
    r = t["Tab 4.15"]
    esigi(anni_di(r[5], "CDEFGHIJKL") == list(ANNI), "Tab 4.15: anni inattesi")
    regioni = {}
    for n, (nome, _, nuts, _) in enumerate(REGIONI, 6):
        esigi(piatto(r[n]["B"]) == nome, f"Tab 4.15: atteso {nome}")
        regioni[nuts] = serie(r[n])
    for i, anno in enumerate(ANNI):
        esigi(abs(sum(v[i] for v in regioni.values()) - totale[i]) <= 2_000_000, f"Tab 4.15 {anno}: le Regioni non sommano al totale")
    return {"totale": totale, "voci": mostrate, "regioni": regioni}


# Nel 2020 e nel 2022 la tavola divide l'anno in periodi: si legge solo la colonna del totale.
def ticket(f: dict) -> dict:
    intestazione, periodo = f[4], f[5]
    colonne = {}
    ultima = None
    for c in "CDEFGHIJKLMNO":
        if c in intestazione:
            ultima = int(re.match(r"\d{4}", str(intestazione[c]))[0])
        colonne[c] = (ultima, piatto(periodo.get(c, "")).lower())
    scelte = {}
    for c, (anno, per) in colonne.items():
        if anno in ANNI and per in ("", "totale"):
            esigi(anno not in scelte, f"Tab 4.12: due colonne per il {anno}")
            scelte[anno] = c
    parziali = {a: [c for c, (y, _) in colonne.items() if y == a] for a in ANNI if a not in scelte}
    esito = {}
    for chiave, inizio, da, a in (("farmaciTicket", "Ticket", 6, 8), ("farmaciDifferenza", "Differenza", 6, 8), ("specialisticaTicket", "Franchigia", 12, 14), ("specialisticaQuota", "Quota fissa", 12, 14)):
        r = riga_di(f, inizio, da, a)
        esito[chiave] = [centesimi(r[scelte[y]], MILIARDO) if y in scelte else sum(centesimi(r[c], MILIARDO) for c in parziali[y] if c in r) for y in ANNI]
    for coppia, da in ((("farmaciTicket", "farmaciDifferenza"), 8), (("specialisticaTicket", "specialisticaQuota"), 14)):
        for y, c in scelte.items():
            i = ANNI.index(y)
            esigi(abs(sum(esito[k][i] for k in coppia) - centesimi(f[da][c], MILIARDO)) <= 2, f"ticket {y}: voci diverse dal totale")
    return esito


def ricette(f: dict) -> dict:
    colonne = {int(re.match(r"\d{4}", str(f[5][c]))[0]): c for c in "CDEFGHIJKLMNO"}
    righe = {"farmaci": f[8], "specialistica": f[12]}
    esigi(piatto(f[6]["B"]) == "Farmaceutica" and piatto(f[10]["B"]) == "Specialistica" and all(piatto(r["B"]).startswith("Ricette Totali") for r in righe.values()), "Tab 4.5 inattesa")
    return {k: [int(r[colonne[y]]) for y in ANNI] for k, r in righe.items()}


def eurostat(dati: bytes, codice: str) -> list[tuple[dict[str, str], float, str | None]]:
    d = json.loads(dati)
    esigi(codice.upper() in json.dumps(d.get("extension", {})).upper(), f"dataset Eurostat inatteso, atteso {codice}")
    dimensioni = [sorted(d["dimension"][i]["category"]["index"], key=d["dimension"][i]["category"]["index"].get) for i in d["id"]]
    esito = []
    for k, combinazione in enumerate(itertools.product(*dimensioni)):
        if str(k) in d["value"]:
            esito.append((dict(zip(d["id"], combinazione)), d["value"][str(k)], (d.get("status") or {}).get(str(k))))
    return esito


def costruisci(cartella: Path, spec: dict) -> tuple[dict, dict[str, list[dict]]]:
    dati = {}
    for f in spec["file"]:
        contenuto = (cartella / f["nome"]).read_bytes()
        esigi(hashlib.sha256(contenuto).hexdigest() == f["sha256"], f"{f['nome']}: hash diverso da quello registrato")
        dati[f["nome"]] = contenuto
    ES = {f["nome"]: eurostat(dati[f["nome"]], f["dataset"]) for f in spec["file"] if f["nome"].startswith("eurostat-")}
    es = lambda nome, **chi: [(k, v, s) for k, v, s in ES[f"eurostat-{nome}.json"] if all(k.get(c) == x for c, x in chi.items())]  # noqa: E731
    rgs = ragioneria(dati["rgs-tavole.xlsx"])
    nuts = [r[2] for r in REGIONI]

    def territori(nome: str, anni: tuple[int, ...], **chi: str) -> dict[str, list]:
        valori = {(k["geo"], int(k["time"])): v for k, v, _ in es(nome, **chi)}
        return {g: [valori.get((g, y)) for y in anni] for g in [*nuts, "IT"]}

    popolazione = territori("pop", ANNI)
    for i, anno in enumerate(ANNI):
        esigi(sum(popolazione[g][i] for g in nuts) == popolazione["IT"][i], f"popolazione {anno}: le Regioni non sommano all'Italia")
    anni_dotazione = tuple(range(2014, 2025))
    letti, medici = territori("letti", anni_dotazione, unit="NR"), territori("medici", anni_dotazione, unit="NR")
    for nome, serie in (("posti letto", letti), ("medici", medici)):
        for i, anno in enumerate(anni_dotazione):
            esigi(abs(sum(serie[g][i] for g in nuts) - serie["IT"][i]) <= 2, f"{nome} {anno}: le Regioni non sommano all'Italia")
    anni_vita = tuple(range(2014, 2025))
    vita = territori("vita", anni_vita)
    motivo = {"reason": "TXP_TFAR_WLIST"}
    anni_r = tuple(range(2017, 2026))
    rinunce_regioni = {(k["geo"], int(k["time"])): v for k, v, _ in es("rinunce_r", **motivo)}
    anni_rinunce = tuple(y for y in range(2017, 2026) if any(int(k["time"]) == y for k, *_ in es("rinunce", geo="IT", quant_inc="TOTAL", **motivo)))
    quote = {}
    for geo in ("IT", "EU27_2020"):
        for q in ("TOTAL", "QU1", "QU5"):
            v = {int(k["time"]): x for k, x, _ in es("rinunce", geo=geo, quant_inc=q, **motivo)}
            quote[f"{'italia' if geo == 'IT' else 'ue'}{ {'TOTAL': 'Tutti', 'QU1': 'Poveri', 'QU5': 'Ricchi'}[q]}"] = [v[y] for y in anni_rinunce]
    motivi = {nome: [next(v for k, v, _ in es("rinunce", geo="IT", quant_inc="TOTAL", reason=codice) if int(k["time"]) == y) for y in anni_rinunce] for nome, codice in (("costo", "TXP"), ("attesa", "WLIST"))}

    anno_ue = 2024
    europa = []
    for geo, nome in [*PAESI.items(), ("EU27_2020", "Media Ue")]:
        v = {(k["unit"], k["icha11_hf"]): (x, s) for k, x, s in es("hf", geo=geo, time=str(anno_ue))}
        if ("PC_GDP", "HF1") in v and ("PPS_HAB", "HF1") in v:
            europa.append({"id": geo, "nome": nome, "pil": v["PC_GDP", "HF1"][0], "pps": v["PPS_HAB", "HF1"][0], "famiglie": round(100 * v["PPS_HAB", "HF3"][0] / v["PPS_HAB", "TOT_HF"][0], 1),
                           "provvisorio": bool({v["PC_GDP", "HF1"][1], v["PPS_HAB", "HF1"][1]} & {"p", "e", "ep"})})
    esigi({"IT", "DE", "FR", "ES", "EU27_2020"} <= {p["id"] for p in europa}, "confronto europeo incompleto")
    esigi(len(europa) == len(PAESI) + 1, f"paesi mancanti: {set(PAESI) - {p['id'] for p in europa}}")

    organico = []
    for geo in ("IT", "DE", "FR", "ES"):
        voce = {"id": geo, "nome": PAESI[geo]}
        for nome, codice in (("medici", "PHYS"), ("infermieri", "NRS")):
            serie = [(int(k["time"]), v) for k, v, _ in es("personale", geo=geo, med_spec=codice, wstatus="PRACT", unit="P_HTHAB")]
            anno, valore = max(serie)
            voce[nome], voce[f"{nome}Anno"] = valore, anno
        organico.append(voce)

    attese = {}
    for r in csv.DictReader(io.StringIO(dati["ocse-attese.csv"].decode("utf-8-sig"))):
        esigi(r["REF_AREA"] == "ITA" and r["WAITING_TIME"] == "WTSP", "OCSE: riga inattesa")
        if r["MEDICAL_PROCEDURE"] in INTERVENTI and int(r["TIME_PERIOD"]) >= 2015:
            campo = {("WAIT_MEDIAN", "D"): "mediana", ("WAIT_MEAN", "D"): "media"}.get((r["MEASURE"], r["UNIT_MEASURE"]), "oltre3mesi" if "3 months" in r["Unit of measure"] else None)
            esigi(campo, f"OCSE: misura inattesa {r['MEASURE']} {r['Unit of measure']}")
            chiave = (r["MEDICAL_PROCEDURE"], campo, int(r["TIME_PERIOD"]))
            esigi(chiave not in attese, f"OCSE: riga doppia {chiave}")
            attese[chiave] = float(r["OBS_VALUE"])
    anni_attese = tuple(range(2015, max(y for *_, y in attese) + 1))
    interventi = [{"id": i, "nome": nome, **{campo: [attese.get((codice, campo, y)) for y in anni_attese] for campo in ("mediana", "media", "oltre3mesi")}} for codice, (i, nome) in INTERVENTI.items()]
    esigi(all(v is not None for r in interventi for v in (r["mediana"][-1], r["oltre3mesi"][-1])), "OCSE: ultimo anno incompleto")

    regioni = []
    for _, nome, g, mappa in REGIONI:
        regioni.append({"id": g, "nome": nome, "mappa": mappa, "popolazione": popolazione[g], **{k: rgs["regionali"][k][g] for k, *_ in TAVOLE_REGIONALI}, "cittadini": rgs["cittadini"]["regioni"][g],
                        "letti": letti[g], "medici": medici[g], "vita": vita[g], "rinunce": [rinunce_regioni.get((g, y)) for y in anni_r]})
    documento = {
        "aggiornato": spec["scaricato"], "fonti": spec["fonti"], "anni": list(ANNI),
        "nazionale": {**rgs["nazionale"], "popolazione": popolazione["IT"]}, "componenti": rgs["componenti"], "italia": rgs["italia"],
        "anniDotazione": list(anni_dotazione), "dotazione": {"letti": letti["IT"], "medici": medici["IT"]}, "anniVita": list(anni_vita), "vita": vita["IT"],
        "anniRinunceRegioni": list(anni_r), "regioni": regioni,
        "cittadini": {"totale": rgs["cittadini"]["totale"], "voci": rgs["cittadini"]["voci"]}, "ticket": rgs["ticket"], "ricette": rgs["ricette"],
        "rinunce": {"anni": list(anni_rinunce), **quote, **motivi}, "europa": {"anno": anno_ue, "paesi": europa}, "organico": organico,
        "attese": {"anni": list(anni_attese), "interventi": interventi},
    }
    return documento, righe(documento, ES, dati["ocse-attese.csv"], fogli(dati["rgs-tavole.xlsx"]))


def righe(d: dict, es: dict, ocse: bytes, tavole: dict) -> dict[str, list[dict]]:
    """Tutte le osservazioni scaricate, anche quelle che la pagina non mostra."""
    osservazioni = [{"dataset": nome.removeprefix("eurostat-").removesuffix(".json"), "territorio": k["geo"], "anno": int(k["time"]), "unita": k.get("unit", ""),
                     "dimensioni": json.dumps({x: y for x, y in k.items() if x not in ("geo", "time", "unit", "freq")}, sort_keys=True), "valore": repr(v), "stato": s or ""}
                    for nome, elenco in es.items() for k, v, s in elenco]
    celle = [{"tavola": nome, "titolo": titolo(f), "riga": n, "etichetta": piatto(r.get("B", "")), "colonna": c, "testo": "" if isinstance(v, float) else piatto(v), "valore": repr(v) if isinstance(v, float) else ""}
             for nome, f in tavole.items() for n, r in sorted(f.items()) for c, v in r.items() if c != "B"]
    attese = [{"intervento": r["Medical procedure"], "codice": r["MEDICAL_PROCEDURE"], "misura": r["Measure"], "unita": r["Unit of measure"], "anno": int(r["TIME_PERIOD"]), "valore": r["OBS_VALUE"], "stato": r["OBS_STATUS"]}
              for r in csv.DictReader(io.StringIO(ocse.decode("utf-8-sig")))]
    regioni = [{"nuts": r["id"], "territorio": r["nome"], "anno": anno, "popolazione": r["popolazione"][i], **{re.sub("[A-Z]", lambda m: "_" + m[0].lower(), k): r[k][i] for k in [*(t[0] for t in TAVOLE_REGIONALI), "cittadini"]}}
               for r in d["regioni"] for i, anno in enumerate(d["anni"])]
    return {"eurostat": osservazioni, "ragioneria": celle, "attese": attese, "regioni": regioni}


def scarica(cartella: Path, spec: dict) -> None:
    cartella.mkdir(parents=True, exist_ok=True)
    for f in spec["file"]:
        for tentativo in range(4):
            try:
                with urlopen(Request(f["url"], headers={"User-Agent": "open-data-check/1.0", **f.get("intestazioni", {})}), timeout=120) as risposta:
                    (cartella / f["nome"]).write_bytes(risposta.read())
                break
            except OSError:
                if tentativo == 3:
                    raise
                time.sleep(2 ** (tentativo + 1))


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
        (a.out / "sanita.json").write_text(json.dumps(documento, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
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
