"""Mappa dei ritardi dei treni: fermate per stazione, categoria e mese.

Fonte: tabelle mensili delle fermate di trainstats-dashboard (DrElegantia, GNU
GPL v3), costruite sui dati di TrainStats. Lo script parte da una copia locale
del repository a un commit fissato, unisce i nomi della stessa stazione secondo
l'elenco rivisto in specs/ritardi-treni-stazioni.json e scrive file statici.

    git clone https://github.com/DrElegantia/trainstats-dashboard
    python scripts/etl/ritardi_treni.py <cartella> --commit <sha>

Leggere i Parquet richiede duckdb, che non fa parte dei requisiti della CI.
"""
from __future__ import annotations

import argparse
import gzip
import hashlib
import json
import math
import subprocess
from collections import defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
SPEC = ROOT / "scripts/etl/specs/ritardi-treni-stazioni.json"
USCITA = ROOT / "public/mappe/treni"
MANIFESTO = ROOT / "src/data/generated/ritardi-treni.json"
COLONNE = ("mese", "nome_stazione", "categoria", "fermate_totali", "fermate_servite", "fermate_soppresse", "non_rilevate",
           "fermate_con_misura", "in_ritardo", "in_orario", "in_anticipo", "ritardo_medio", "giorni_coperti", "giorni_attesi")
"""Ogni cella pubblicata: fermate previste, arrivi misurati, in ritardo, soppresse, minuti di ritardo sommati."""
COLONNE_TRATTE = ("mese", "da", "a", "categoria", "corse", "con_misura", "in_ritardo", "in_orario", "in_anticipo", "fermate_soppresse", "oltre_15", "minuti_ritardo_tot")
GRUPPI = {"regionali": ("REG", "MET", "IR", "DIR"), "intercity": ("IC", "ICN", "EXP"), "alta": ("FR", "FA", "FB", "ES*", "ECFR"),
          "altri": ("EC", "EN", "INV", "NCL", "MRV", "CP", "")}
GRUPPO = {categoria: gruppo for gruppo, categorie in GRUPPI.items() for categoria in categorie}
"""Sotto questa soglia di arrivi misurati in un anno una percentuale non dice nulla."""
MINIMO_ANNO = 300
RIGHE_PER_FILE = 5000
PRIMO, ULTIMO = "2020-01", "2026-07"


def mesi_attesi(primo: str, ultimo: str) -> list[str]:
    anno, mese = map(int, primo.split("-"))
    fuori = []
    while f"{anno}-{mese:02d}" <= ultimo:
        fuori.append(f"{anno}-{mese:02d}")
        anno, mese = (anno + 1, 1) if mese == 12 else (anno, mese + 1)
    return fuori


def indice_stazioni(stazioni: list[dict]) -> dict[str, int]:
    indice: dict[str, int] = {}
    for numero, stazione in enumerate(stazioni):
        for nome in stazione["fonte"]:
            if nome in indice:
                raise ValueError(f"{nome}: assegnato a due stazioni")
            indice[nome] = numero
    return indice


def _controlla(r: dict) -> None:
    dove = f"{r['mese']} {r['nome_stazione']} {r['categoria']}"
    if r["fermate_totali"] != r["fermate_servite"] + r["fermate_soppresse"] + r["non_rilevate"]:
        raise ValueError(f"{dove}: le fermate non tornano")
    misure = r["fermate_con_misura"]
    if misure != r["in_ritardo"] + r["in_orario"] + r["in_anticipo"] or misure > r["fermate_servite"]:
        raise ValueError(f"{dove}: gli arrivi misurati non tornano")
    medio = r["ritardo_medio"]
    if misure and (medio is None or not math.isfinite(medio) or medio < 0):
        raise ValueError(f"{dove}: ritardo medio assente")


def aggrega(righe, stazioni: list[dict], mesi: list[str]) -> dict:
    indice, posto = indice_stazioni(stazioni), {mese: i for i, mese in enumerate(mesi)}
    anni = defaultdict(lambda: defaultdict(lambda: [0, 0, 0, 0, 0.0]))
    mensili = defaultdict(lambda: [0, 0, 0, 0, 0.0])
    italia = defaultdict(lambda: [0, 0, 0, 0, 0.0])
    italia_mesi = defaultdict(lambda: [0, 0, 0, 0, 0.0])
    giorni: dict[str, tuple[int, int]] = {}
    viste = set()
    for valori in righe:
        r = dict(zip(COLONNE, valori, strict=True))
        chiave = (r["mese"], r["nome_stazione"], r["categoria"])
        if chiave in viste:
            raise ValueError(f"{chiave}: riga ripetuta")
        viste.add(chiave)
        if r["nome_stazione"] not in indice:
            raise ValueError(f"{r['nome_stazione']}: stazione fuori dall'elenco rivisto")
        if r["categoria"] not in GRUPPO:
            raise ValueError(f"{r['categoria']}: categoria sconosciuta")
        if r["mese"] not in posto:
            raise ValueError(f"{r['mese']}: mese fuori periodo")
        _controlla(r)
        copertura = (r["giorni_coperti"], r["giorni_attesi"])
        if giorni.setdefault(r["mese"], copertura) != copertura:
            raise ValueError(f"{r['mese']}: giorni coperti divergenti")
        cella = (r["fermate_totali"], r["fermate_con_misura"], r["in_ritardo"], r["fermate_soppresse"], (r["ritardo_medio"] or 0) * r["fermate_con_misura"])
        anno, numero, gruppo = r["mese"][:4], indice[r["nome_stazione"]], GRUPPO[r["categoria"]]
        for somma in (anni[anno, "tutti"][numero], anni[anno, gruppo][numero], mensili[numero, r["mese"]],
                      italia[anno, "tutti"], italia[anno, gruppo], italia_mesi[r["mese"]]):
            for k, valore in enumerate(cella):
                somma[k] += valore
    persi = [mese for mese in mesi if mese not in giorni]
    if persi:
        raise ValueError(f"mesi assenti: {', '.join(persi)}")

    elenco_anni = sorted({mese[:4] for mese in mesi})
    # Una stazione entra se non è un punto tecnico e se almeno in un anno ha abbastanza arrivi misurati; nei test la soglia non serve.
    soglia = MINIMO_ANNO if len(stazioni) > 100 else 1
    tenute = [i for i, s in enumerate(stazioni) if not s.get("tecnico") and any(anni[a, "tutti"][i][1] >= soglia for a in elenco_anni)]
    intera = lambda cella: [*cella[:4], round(cella[4])] if cella and cella[0] else None
    return {
        "stazioni": [stazioni[i] for i in tenute],
        "anni": {a: {g: [intera(anni[a, g].get(i)) for i in tenute] for g in ("tutti", *GRUPPI)} for a in elenco_anni},
        "mesi": [[intera(mensili.get((i, mese))) for mese in mesi] for i in tenute],
        "italia": {a: {g: intera(italia.get((a, g))) for g in ("tutti", *GRUPPI)} for a in elenco_anni},
        "italiaMesi": [intera(italia_mesi[mese]) for mese in mesi],
        "giorni": [list(giorni[mese]) for mese in mesi],
    }


def aggrega_tratte(righe, stazioni: list[dict], tenute: list[dict], mesi: list[str]) -> list[list[tuple]]:
    """Per ogni stazione di partenza: arrivo, anno, gruppo, treni, arrivi misurati, in ritardo, soppressi, minuti, oltre 15 minuti, mesi contati.

    La fonte pubblica una coppia solo nei mesi con almeno 30 treni: i mesi contati dicono quanta parte dell'anno c'è.
    """
    posto = {id(s): i for i, s in enumerate(tenute)}
    nomi = {nome: posto.get(id(stazioni[i])) for nome, i in indice_stazioni(stazioni).items()}
    anni, gruppi, validi = sorted({mese[:4] for mese in mesi}), list(GRUPPI), set(mesi)
    celle: dict[tuple, list] = defaultdict(lambda: [0] * 6)
    contati: dict[tuple, set] = defaultdict(set)
    viste = set()
    for mese, da, a, categoria, corse, misure, ritardo, orario, anticipo, soppresse, oltre, minuti in righe:
        dove = f"{mese} {da} > {a} {categoria}"
        if (mese, da, a, categoria) in viste:
            raise ValueError(f"{dove}: riga ripetuta")
        viste.add((mese, da, a, categoria))
        if da not in nomi or a not in nomi:
            raise ValueError(f"{dove}: stazione fuori dall'elenco rivisto")
        if categoria not in GRUPPO:
            raise ValueError(f"{dove}: categoria sconosciuta")
        if mese not in validi:
            raise ValueError(f"{dove}: mese fuori periodo")
        if misure != ritardo + orario + anticipo or misure + soppresse > corse or oltre > ritardo:
            raise ValueError(f"{dove}: i treni non tornano")
        # Due grafie della stessa stazione non fanno una tratta; bivi e fermate quasi senza treni non sono sulla mappa.
        partenza, arrivo = nomi[da], nomi[a]
        if partenza is None or arrivo is None or partenza == arrivo:
            continue
        anno = anni.index(mese[:4])
        contati[partenza, arrivo, anno].add(mese)
        somma = celle[partenza, arrivo, anno, gruppi.index(GRUPPO[categoria])]
        for k, valore in enumerate((corse, misure, ritardo, soppresse, minuti, oltre)):
            somma[k] += valore
    fuori: list[list[tuple]] = [[] for _ in tenute]
    for (partenza, arrivo, anno, gruppo), somma in sorted(celle.items()):
        fuori[partenza].append((arrivo, anno, gruppo, *map(round, somma), len(contati[partenza, arrivo, anno])))
    return fuori


def scrivi_tratte(partenze: list[list[tuple]]) -> list[dict]:
    """Un file ogni gruppo di stazioni vicine nell'elenco: chi cerca una tratta ne scarica uno solo, leggero."""
    for vecchio in USCITA.glob("tratte-*.json.gz"):
        vecchio.unlink()
    file, blocco, righe, prima = [], [], 0, 0
    for i, elenco in enumerate(partenze):
        blocco.append([list(colonna) for colonna in zip(*elenco)])
        righe += len(elenco)
        if righe >= RIGHE_PER_FILE or i == len(partenze) - 1:
            file.append({"from": prima, **scrivi(f"tratte-{len(file):03d}", blocco)})
            blocco, righe, prima = [], 0, i + 1
    return file


def leggi_tratte(clone: Path):
    import duckdb
    cartella = clone / "data/gold/tratte"
    colonne = ", ".join(c if c in ("mese", "da", "a", "categoria", "minuti_ritardo_tot") else f"{c}::BIGINT" for c in COLONNE_TRATTE)
    return duckdb.connect().execute(f"select {colonne} from read_parquet('{cartella.as_posix()}/*.parquet')").fetchall()


def leggi(clone: Path):
    import duckdb
    cartella = clone / "data/gold/fermate"
    colonne = ", ".join(f"{c}::BIGINT" if c not in ("mese", "nome_stazione", "categoria", "ritardo_medio") else c for c in COLONNE)
    return duckdb.connect().execute(f"select {colonne} from read_parquet('{cartella.as_posix()}/*.parquet') order by mese, nome_stazione, categoria").fetchall()


def scrivi(nome: str, valore, percorso: Path = USCITA) -> dict:
    testo = json.dumps(valore, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    corpo = gzip.compress(testo, 9, mtime=0)
    impronta = hashlib.sha256(corpo).hexdigest()
    file = f"{nome}-{impronta[:12]}.json.gz"
    for vecchio in percorso.glob(f"{nome}-*.json.gz"):
        vecchio.unlink()
    (percorso / file).write_bytes(corpo)
    return {"file": file, "sha256": impronta, "bytes": len(corpo), "rawBytes": len(testo)}


def a_colonne(celle):
    """Una colonna per misura: stesso contenuto, file molto più piccolo."""
    return [[None if c is None else c[k] for c in celle] for k in range(5)]


def main() -> None:
    lettore = argparse.ArgumentParser()
    lettore.add_argument("clone", type=Path)
    lettore.add_argument("--commit", required=True)
    scelte = lettore.parse_args()
    presente = subprocess.run(["git", "-C", str(scelte.clone), "rev-parse", "HEAD"], check=True, capture_output=True, encoding="utf-8").stdout.strip()
    if presente != scelte.commit:
        raise SystemExit(f"La copia locale è al commit {presente}, atteso {scelte.commit}")
    spec = json.loads(SPEC.read_text(encoding="utf-8"))
    mesi, righe = mesi_attesi(PRIMO, ULTIMO), leggi(scelte.clone)
    dati = aggrega(righe, spec["stazioni"], mesi)
    grezze = leggi_tratte(scelte.clone)
    partenze = aggrega_tratte(grezze, spec["stazioni"], dati["stazioni"], mesi)

    def impronta(cartella: str) -> str:
        ingresso = hashlib.sha256()
        for file in sorted((scelte.clone / "data/gold" / cartella).glob("*.parquet")):
            ingresso.update(file.name.encode("utf-8") + hashlib.sha256(file.read_bytes()).digest())
        return ingresso.hexdigest()

    USCITA.mkdir(parents=True, exist_ok=True)
    elenco = [[s["nome"], s["lat"], s["lon"], s["regione"]] for s in dati["stazioni"]]
    fermate = sum(cella["tutti"][0] for cella in dati["italia"].values())
    tenute = sum(cella[0] for anno in dati["anni"].values() for cella in anno["tutti"] if cella)
    sulla_mappa = sum(cella[0] for anno in dati["anni"].values() for s, cella in zip(dati["stazioni"], anno["tutti"], strict=True) if cella and s["lat"] is not None)
    MANIFESTO.write_text(json.dumps({
        "schemaVersion": 1, "datasetId": "ritardi-treni",
        "source": {
            "title": "trainstats-dashboard, tabelle mensili delle fermate", "owner": "DrElegantia, dati di TrainStats",
            "repository": "https://github.com/DrElegantia/trainstats-dashboard", "commit": scelte.commit, "license": "GNU GPL v3",
            "original": "https://trainstats.altervista.org/", "inputSha256": impronta("fermate"), "rows": len(righe),
            "routesInputSha256": impronta("tratte"), "routesRows": len(grezze),
        },
        "period": {"from": "2020-01-11", "to": "2026-07-26"}, "months": mesi, "days": dati["giorni"],
        "thresholds": {"lateAfterMinutes": 4, "minimumArrivalsPerYear": MINIMO_ANNO},
        "groups": {g: [c for c in categorie if c] for g, categorie in GRUPPI.items()},
        "columns": ["fermate", "arriviMisurati", "arriviInRitardo", "fermateSoppresse", "minutiDiRitardo"],
        "coverage": {"stations": len(elenco), "located": sum(r[1] is not None for r in elenco), "sourceNames": sum(len(s["fonte"]) for s in spec["stazioni"]),
                     "stops": fermate, "stopsInStations": tenute, "stopsOnMap": sulla_mappa},
        "italy": dati["italia"], "italyMonths": dati["italiaMesi"],
        "stations": scrivi("stazioni", elenco),
        "series": {g: scrivi(f"serie-{g}", [a_colonne(dati["anni"][a][g]) for a in dati["anni"]]) for g in ("tutti", *GRUPPI)},
        "routes": {"columns": ["arrivo", "anno", "tipo", "treni", "arriviMisurati", "arriviInRitardo", "arriviSoppressi", "minutiDiRitardo", "oltre15Minuti", "mesiContati"],
                   "kinds": list(GRUPPI), "pairs": sum(len({riga[0] for riga in elenco}) for elenco in partenze), "files": scrivi_tratte(partenze)},
        "monthly": {a: scrivi(f"mesi-{a}", [a_colonne([riga[m] for riga in dati["mesi"]]) for m, mese in enumerate(mesi) if mese.startswith(a)]) for a in dati["anni"]},
    }, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print({"stazioni": len(elenco), "fermate": fermate, "nelle stazioni": tenute / fermate, "sulla mappa": sulla_mappa / fermate})


if __name__ == "__main__":
    main()
