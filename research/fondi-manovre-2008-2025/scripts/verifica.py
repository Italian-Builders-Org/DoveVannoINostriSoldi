#!/usr/bin/env python3
"""Controlla le tabelle della ricerca, senza rete.

    python3 research/fondi-manovre-2008-2025/scripts/verifica.py              # dati e somme
    python3 research/fondi-manovre-2008-2025/scripts/verifica.py --scarica    # scarica i PDF in .cache
    python3 research/fondi-manovre-2008-2025/scripts/verifica.py --pdf        # rilegge ogni cifra dai PDF

`--pdf` richiede `pdftotext` (poppler).
"""

from __future__ import annotations

import argparse
import csv
import hashlib
import json
import re
import subprocess
import sys
from collections import Counter, defaultdict
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from typing import Any

sys.path.insert(0, str(Path(__file__).resolve().parent))
from leggi_conti import IMPORTI, leggi, testo_pdf  # noqa: E402

QUI = Path(__file__).resolve().parents[1]
CACHE = QUI.parents[1] / ".cache/fondi-manovre-2008-2025"
LETTURE = (
    "leggibile",
    "capitolo condiviso",
    "da ripartire o tolto",
    "girato alla Presidenza del Consiglio",
    "diviso fra molti capitoli",
    "capitolo indicato, conto non ricostruito",
    "senza capitolo",
)
ESITI = (
    "spostato su altri capitoli",
    "usato per lo scopo del fondo",
    "tagliato o usato per altro",
    "tagliato nel 2008",
    "in gran parte non usato",
    "pagato dal capitolo",
    "nessun pagamento sul capitolo",
    "rinviato agli anni dopo",
    "spostato, arrivo non trovato",
    "non trovato",
)
QUOTE = ("90% o più", "dal 50 al 90%", "dal 2 al 50%", "meno del 2%")
# Entrate e uscite dello stesso anno si annullano: nel PDF il capitolo c'è, ma senza cifre.
RIGA_VUOTA = {"2017-433-216"}
# Centesimi di euro. "previsto" vale per tutte le 63 misure, il resto per le 32 con un capitolo proprio.
# Capitoli del ministero dell'Economia che il conto finanziario 2025 della Presidenza registra in entrata.
PRESIDENZA_2025 = {"215", "225", "261", "269", "271", "725", "854", "900", "904"}
ATTESI_2025 = {
    "previsto": 302_581_840_000,
    "iniziale": 96_336_700_000,
    "definitivo": 93_039_267_700,
    "impegnato": 90_238_911_977,
    "pagato": 76_599_995_155,
    "non_usato": 2_800_355_723,
    "ancora in elenco": 11,
}
# Fondi leggibili con residui passati ad altri capitoli: la nota lo dice.
RESIDUI_USCITI = {"2008-2/508-620", "2008-2/322-503"}
SENZA_CONTO = {"diviso fra molti capitoli", "capitolo indicato, conto non ricostruito", "senza capitolo"}


class ErroreRicerca(Exception):
    """Una tabella non rispetta il contratto."""


def controlla(vero: bool, messaggio: str) -> None:
    if not vero:
        raise ErroreRicerca(messaggio)


def tabella(nome: str) -> list[dict[str, str]]:
    with (QUI / "data" / nome).open(encoding="utf-8", newline="") as file:
        return list(csv.DictReader(file))


def fonti() -> dict[str, dict[str, Any]]:
    manifest = json.loads((QUI / "sources/manifest.json").read_text(encoding="utf-8"))
    for riga in manifest["rendiconti"]:
        controlla(re.fullmatch(r"[0-9a-f]{64}", riga["sha256"]) is not None, f"manifest: SHA-256 di {riga['file']}")
        controlla(riga["url"].startswith("https://www.rgs.mef.gov.it/"), f"manifest: indirizzo di {riga['file']}")
    return {riga["file"]: riga for riga in manifest["rendiconti"]}


def periodo(manovra: int) -> str:
    return "2008-2014" if manovra <= 2014 else "2015-2018" if manovra <= 2018 else "2019-2025"


def somme_per_fondo(anni: list[dict[str, str]]) -> dict[str, Counter[str]]:
    """Centesimi di euro di ogni fondo, sommati su tutti gli anni."""
    somme: dict[str, Counter[str]] = defaultdict(Counter)
    for riga in anni:
        somme[riga["id"]].update({campo: int(riga[campo]) for campo in IMPORTI})
    return somme


def verifica_dati(fondi: list[dict[str, str]], anni: list[dict[str, str]], file: dict[str, dict[str, Any]]) -> None:
    """Identità contabili, chiavi, provenienza e importi derivati."""
    per_id = {riga["id"]: riga for riga in fondi}
    controlla(len(per_id) == len(fondi), "fondi.csv: id ripetuti")
    chiavi = Counter(tuple(r[k] for k in ("id", "anno", "ministero", "capitolo", "piano", "ex_ministero")) for r in anni)
    controlla(max(chiavi.values()) == 1, "fondi_anni.csv: righe ripetute")
    somme = somme_per_fondo(anni)
    usano: dict[tuple[str, str], set[str]] = defaultdict(set)
    for riga in anni:
        usano[riga["ministero"], riga["capitolo"]].add(riga["id"])
        dove = f"{riga['id']} {riga['anno']} {riga['ministero']}-{riga['capitolo']}"
        controlla(riga["id"] in per_id, f"{dove}: fondo sconosciuto")
        controlla(int(riga["anno"]) >= int(per_id[riga["id"]]["manovra"]), f"{dove}: anno prima della manovra")
        controlla(riga["file"] in file and file[riga["file"]]["anno"] == int(riga["anno"]), f"{dove}: fonte assente")
        controlla(int(riga["pagina"]) > 0, f"{dove}: pagina")
        valori = {campo: int(riga[campo]) for campo in IMPORTI}
        controlla(valori["iniziale"] + valori["variazioni"] == valori["definitivo"], f"{dove}: definitivo che non torna")
        controlla(
            valori["pagato_competenza"] + valori["da_pagare"] + valori["economie"] == valori["definitivo"],
            f"{dove}: pagato, da pagare ed economie non danno il definitivo",
        )
        girato = "PRESIDENZA DEL CONSIGLIO" in riga["nome"]
        controlla(not girato or per_id[riga["id"]]["lettura"] != "leggibile", f"{dove}: girato alla Presidenza, non pagato")
    for fondo in fondi:
        dove, lettura = fondo["id"], fondo["lettura"]
        controlla(lettura in LETTURE, f"{dove}: lettura sconosciuta")
        controlla(bool(fondo["prova_legame"]), f"{dove}: manca la prova del legame")
        controlla(fondo["legame"] != "diretto" or " p. " in fondo["prova_legame"], f"{dove}: legame diretto senza pagina")
        controlla(all(u.startswith("https://") for u in fondo["url_esito"].split()), f"{dove}: fonte dell'esito")
        controlla((lettura == "senza capitolo") == (fondo["legame"] == "nessuno"), f"{dove}: legame e lettura discordano")
        ha_esito = lettura == "da ripartire o tolto"
        controlla(fondo["esito"] in ESITI if ha_esito else not fondo["esito"], f"{dove}: esito assente o di troppo")
        controlla((dove in somme) == (lettura not in SENZA_CONTO and dove not in RIGA_VUOTA), f"{dove}: conto assente o di troppo")
        controlla((fondo["pagato_mln"] != "") == (lettura == "leggibile"), f"{dove}: pagato scritto dove non si legge")
        pagato = somme[dove]["pagato_competenza"] + somme[dove]["pagato_residui"] if dove in somme else 0
        if lettura == "leggibile":
            controlla(pagato <= somme[dove]["definitivo"], f"{dove}: pagato oltre lo stanziato")
            controlla(fondo["pagato_mln"] == f"{pagato / 1e8:.3f}", f"{dove}: pagato diverso dai conti")
            controlla(fondo["stanziato_mln"] == f"{somme[dove]['definitivo'] / 1e8:.3f}", f"{dove}: stanziato diverso")
        condiviso = fondo["pagato_minimo_mln"] or fondo["pagato_massimo_mln"]
        controlla(not condiviso or lettura == "capitolo condiviso", f"{dove}: minimo e massimo fuori posto")
        if condiviso:
            minimo, massimo = float(fondo["pagato_minimo_mln"]), float(fondo["pagato_massimo_mln"])
            controlla(massimo > 0 or pagato == 0 or fondo["previsto_mln"] != "", f"{dove}: zero pagato senza un importo del comma")
            controlla(0 <= minimo <= massimo <= pagato / 1e8 + 0.001, f"{dove}: minimo e massimo oltre il pagato del capitolo")
        presidenza = [fondo[f"{voce}_presidenza_mln"] for voce in ("trasferito", "impegnato", "pagato")]
        controlla(not any(presidenza) or lettura == "girato alla Presidenza del Consiglio", f"{dove}: Presidenza fuori posto")
        if presidenza[0]:
            controlla(abs(float(presidenza[0]) - pagato / 1e8) < 0.0006, f"{dove}: trasferito diverso dai conti")
        if presidenza[2]:
            controlla(float(presidenza[2]) <= float(presidenza[1]), f"{dove}: la Presidenza paga più di quanto impegna")
    leggibili = {f["id"] for f in fondi if f["lettura"] == "leggibile"}
    controlla({i for i in leggibili if not residui_continui(i, anni)} == RESIDUI_USCITI, "fondi.csv: residui di altri capitoli in un fondo leggibile")
    controlla(all("residui" in per_id[i]["nota"] for i in RESIDUI_USCITI), "fondi.csv: la nota non dice che i residui sono usciti")
    for insieme in usano.values():
        for uno in insieme & leggibili:
            for altro in insieme - {uno}:
                posto = f"manovra {per_id[altro]['manovra']}, "
                posto += "" if per_id[altro]["articolo"] == "1" else f"articolo {per_id[altro]['articolo']}, "
                posto += f"comma {per_id[altro]['comma']}"
                controlla(posto in per_id[uno]["nota"], f"{uno}: la nota non dice che il capitolo è anche di {altro}")


def residui_continui(fondo: str, anni: list[dict[str, str]]) -> bool:
    """I residui a fine anno sono quelli con cui parte l'anno dopo: altrimenti si mescolano soldi di altri capitoli."""
    per_anno: dict[int, Counter[str]] = defaultdict(Counter)
    for riga in anni:
        if riga["id"] == fondo:
            per_anno[int(riga["anno"])].update({campo: int(riga[campo]) for campo in IMPORTI})
    finali = 0
    for anno in range(min(per_anno), 2026):
        conto = per_anno.get(anno, Counter())
        iniziali = conto["pagato_residui"] + conto["economie_residui"] + conto["residui_finali"] - conto["da_pagare"]
        if iniziali != finali:
            return False
        finali = conto["residui_finali"]
    return True


def quota(conto: Counter[str]) -> str:
    """Sui centesimi: con i milioni arrotondati l'89,96% diventerebbe 90%."""
    stanziato, pagato = conto["definitivo"], conto["pagato_competenza"] + conto["pagato_residui"]
    for soglia, voce in ((90, QUOTE[0]), (50, QUOTE[1]), (2, QUOTE[2])):
        if pagato * 100 >= soglia * stanziato:
            return voce
    return QUOTE[3]


def verifica_decreti(decreti: list[dict[str, str]]) -> None:
    """Le 63 misure della manovra 2025: identità contabili e totali."""
    controlla(len({r["comma"] for r in decreti}) == len(decreti) == 63, "decreti_2025.csv: commi ripetuti o mancanti")
    campi = ("iniziale", "variazioni", "definitivo", "impegnato", "pagato", "da_pagare", "non_usato")
    seguiti = [r for r in decreti if r["legame"] == "capitolo proprio"]
    totali: Counter[str] = Counter()
    for riga in decreti:
        dove = f"decreti_2025.csv comma {riga['comma']}"
        controlla(all((riga[c] != "") == (riga in seguiti) for c in campi), f"{dove}: conto assente o di troppo")
        controlla(set(riga["mancante_a"].split()) <= {"mag25", "nov25", "feb26", "mag26", "nov26"}, f"{dove}: elenco sconosciuto")
        totali["previsto"] += round(float(riga["stanziato_manovra"] or 0) * 100)
        if riga not in seguiti:
            continue
        v = {c: round(float(riga[c]) * 100) for c in campi}
        controlla(v["iniziale"] + v["variazioni"] == v["definitivo"], f"{dove}: definitivo che non torna")
        controlla(v["impegnato"] + v["non_usato"] == v["definitivo"], f"{dove}: impegnato e non usato non danno il definitivo")
        controlla(v["pagato"] + v["da_pagare"] == v["impegnato"], f"{dove}: pagato e da pagare non danno l'impegnato")
        totali.update(v)
        totali["ancora in elenco"] += "feb26" in riga["mancante_a"].split()
    presidenza = {r["comma"] for r in decreti if r["presidenza"]}
    controlla(presidenza == PRESIDENZA_2025, "decreti_2025.csv: misure girate alla Presidenza diverse da quelle nel suo conto 2025")
    attesi = ATTESI_2025
    controlla({k: totali[k] for k in attesi} == attesi, "decreti_2025.csv: i totali non tornano")


def verifica_tagli(tagli: list[dict[str, str]], fondi: list[dict[str, str]], anni: list[dict[str, str]]) -> None:
    """Il decreto di variazione del 2008: 91 capitoli perdono soldi, 2 ne ricevono."""
    controlla(len({(r["ministero"], r["capitolo"]) for r in tagli}) == len(tagli), "tagli_2008.csv: capitoli ripetuti")
    tolti = [int(r["variazione"]) for r in tagli if int(r["variazione"]) < 0]
    dati = {f"{r['ministero']}-{r['capitolo']}": int(r["variazione"]) for r in tagli if int(r["variazione"]) > 0}
    controlla((len(tolti), sum(tolti)) == (91, -171_855_000_000), "tagli_2008.csv: il totale tolto non torna")
    controlla(dati == {"080-1321": 70_250_000_000, "020-3076": 11_500_000_000}, "tagli_2008.csv: chi riceve non torna")
    seguiti = {r["id_fondo"] for r in tagli if r["id_fondo"]}
    citati = {f["id"] for f in fondi if "DL 93/2008 (articolo 5)" in f["nota"]}
    controlla(seguiti == citati, "tagli_2008.csv e fondi.csv non indicano gli stessi fondi")
    conti = {(r["id"], r["ministero"], r["capitolo"]): r for r in anni if r["anno"] == "2008"}
    azzerati = {f["id"] for f in fondi if f["esito"] == "tagliato nel 2008"}
    for riga in (r for r in tagli if r["id_fondo"]):
        conto = conti.get((riga["id_fondo"], riga["ministero"], riga["capitolo"]))
        controlla(conto is not None, f"tagli_2008.csv: {riga['id_fondo']} non sta sul capitolo {riga['ministero']}-{riga['capitolo']}")
        controlla(riga["id_fondo"] not in azzerati or (int(conto["definitivo"]) == 0 and int(riga["variazione"]) < 0), f"tagli_2008.csv: {riga['id_fondo']} non è azzerato")
    tolto = sum(int(r["variazione"]) for r in tagli if r["id_fondo"] in azzerati)
    controlla((len(azzerati), tolto) == (14, -15_125_000_000), "tagli_2008.csv: il totale dei fondi azzerati non torna")


def tabelle(fondi: list[dict[str, str]], anni: list[dict[str, str]]) -> list[str]:
    """Le righe delle tabelle del README che si ricavano dai dati."""
    periodi = ("2008-2014", "2015-2018", "2019-2025")
    somme = somme_per_fondo(anni)
    conta: Counter[tuple[str, str]] = Counter()
    soldi: Counter[tuple[str, str]] = Counter()
    for fondo in fondi:
        quando = periodo(int(fondo["manovra"]))
        conta[fondo["lettura"], quando] += 1
        conta[fondo["esito"], quando] += 1
        if fondo["lettura"] == "leggibile":
            conta[quota(somme[fondo["id"]]), quando] += 1
            for campo in ("stanziato_mln", "pagato_mln"):
                soldi[campo, quando] += round(float(fondo[campo]) * 1000)
    righe = []
    for voce in (*LETTURE, *QUOTE, *ESITI):
        valori = [conta[voce, quando] for quando in periodi]
        righe.append(f"| {voce[0].upper()}{voce[1:]} | {' | '.join(map(str, valori))} | {sum(valori)} |")
    for campo, nome in (("stanziato_mln", "Stanziati (milioni)"), ("pagato_mln", "Pagati (milioni)")):
        righe.append(f"| {nome} | {' | '.join(f'{soldi[campo, q] / 1000:,.0f}'.replace(',', '.') for q in periodi)} | |")
    return righe


def scarica(file: dict[str, dict[str, Any]]) -> None:
    CACHE.mkdir(parents=True, exist_ok=True)

    def uno(riga: dict[str, Any]) -> None:
        destinazione = CACHE / riga["file"]
        if not destinazione.exists():
            subprocess.run(["curl", "-fsSL", "-m", "180", "-A", "Mozilla/5.0", "-o", str(destinazione), riga["url"]], check=True)
        if hashlib.sha256(destinazione.read_bytes()).hexdigest() != riga["sha256"]:
            destinazione.rename(destinazione.with_suffix(".rifiutato"))
            raise ErroreRicerca(f"{riga['file']}: il PDF non è quello del manifest")

    with ThreadPoolExecutor(6) as gruppo:
        list(gruppo.map(uno, file.values()))


def rileggi(anni: list[dict[str, str]], decreti: list[dict[str, str]], file: dict[str, dict[str, Any]], cartella: Path) -> int:
    """Confronta ogni cifra di fondi_anni.csv e i conti di decreti_2025.csv con i PDF."""

    def uno(nome: str) -> list[dict[str, Any]]:
        pdf = cartella / nome
        controlla(hashlib.sha256(pdf.read_bytes()).hexdigest() == file[nome]["sha256"], f"{nome}: SHA-256 diverso")
        return leggi(nome, testo_pdf(pdf))

    chiave = ("file", "pagina", "capitolo", "piano", "ex_ministero")
    with ThreadPoolExecutor(6) as gruppo:
        righe_pdf = [r for righe in gruppo.map(uno, sorted({a["file"] for a in anni})) for r in righe]
    lette = {tuple(r[k] for k in chiave): r for r in righe_pdf}
    celle = 0
    for riga in anni:
        letta = lette.get(tuple(riga[k] for k in chiave))
        if letta is None:
            raise ErroreRicerca(f"{riga['id']} {riga['file']} p. {riga['pagina']}: riga assente nel PDF")
        for campo in IMPORTI:
            controlla(int(riga[campo]) == letta[campo], f"{riga['id']} {riga['file']} p. {riga['pagina']}: {campo} diverso")
            celle += 1
    conti_2025: dict[str, Counter[str]] = defaultdict(Counter)
    for letta in righe_pdf:
        if letta["anno"] == "2025":
            conti_2025[f"{letta['ministero'][:2]}/{letta['capitolo']}"].update({campo: letta[campo] for campo in IMPORTI})
    for riga in decreti:
        if riga["legame"] != "capitolo proprio":
            continue
        somma: Counter[str] = Counter()
        for capitolo in riga["capitolo"].split("+"):
            controlla(capitolo in conti_2025, f"comma {riga['comma']}: capitolo {capitolo} assente nel PDF")
            somma.update(conti_2025[capitolo])
        dal_pdf = {
            "iniziale": somma["iniziale"],
            "variazioni": somma["variazioni"],
            "definitivo": somma["definitivo"],
            "impegnato": somma["pagato_competenza"] + somma["da_pagare"],
            "pagato": somma["pagato_competenza"],
            "da_pagare": somma["da_pagare"],
            "non_usato": somma["economie"],
        }
        for campo, valore in dal_pdf.items():
            controlla(round(float(riga[campo]) * 100) == valore, f"comma {riga['comma']}: {campo} diverso dal PDF")
            celle += 1
    return celle


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--scarica", action="store_true")
    parser.add_argument("--pdf", action="store_true")
    parser.add_argument("--cartella", type=Path, default=CACHE, help="dove stanno i PDF")
    args = parser.parse_args()
    fondi, anni, file = tabella("fondi.csv"), tabella("fondi_anni.csv"), fonti()
    verifica_dati(fondi, anni, file)
    verifica_tagli(tabella("tagli_2008.csv"), fondi, anni)
    decreti = tabella("decreti_2025.csv")
    verifica_decreti(decreti)
    testo = (QUI / "README.md").read_text(encoding="utf-8")
    for riga in tabelle(fondi, anni):
        controlla(riga in testo, f"README.md: manca la riga {riga}")
    print(f"fondi: {len(fondi)}, righe dei conti: {len(anni)}, tabelle del README uguali ai dati")
    if args.scarica:
        scarica(file)
    if args.pdf:
        print(f"cifre rilette dai PDF e uguali: {rileggi(anni, decreti, file, args.cartella)}")


if __name__ == "__main__":
    main()
