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
    return {riga["file"]: riga for riga in manifest["rendiconti"]}


def periodo(manovra: int) -> str:
    return "2008-2014" if manovra <= 2014 else "2015-2018" if manovra <= 2018 else "2019-2025"


def verifica_dati(fondi: list[dict[str, str]], anni: list[dict[str, str]], file: dict[str, dict[str, Any]]) -> None:
    """Identità contabili, chiavi, provenienza e importi derivati."""
    per_id = {riga["id"]: riga for riga in fondi}
    controlla(len(per_id) == len(fondi), "fondi.csv: id ripetuti")
    chiavi = Counter(tuple(r[k] for k in ("id", "anno", "ministero", "capitolo", "piano", "ex_ministero")) for r in anni)
    controlla(max(chiavi.values()) == 1, "fondi_anni.csv: righe ripetute")
    somme: dict[str, Counter[str]] = defaultdict(Counter)
    for riga in anni:
        dove = f"{riga['id']} {riga['anno']} {riga['ministero']}-{riga['capitolo']}"
        controlla(riga["id"] in per_id, f"{dove}: fondo sconosciuto")
        controlla(int(riga["anno"]) >= int(per_id[riga["id"]]["manovra"]), f"{dove}: anno prima della manovra")
        controlla(riga["file"] in file and file[riga["file"]]["anno"] == int(riga["anno"]), f"{dove}: fonte assente")
        valori = {campo: int(riga[campo]) for campo in IMPORTI}
        controlla(valori["iniziale"] + valori["variazioni"] == valori["definitivo"], f"{dove}: definitivo che non torna")
        controlla(
            valori["pagato_competenza"] + valori["da_pagare"] + valori["economie"] == valori["definitivo"],
            f"{dove}: pagato, da pagare ed economie non danno il definitivo",
        )
        somme[riga["id"]].update(valori)
        girato = "PRESIDENZA DEL CONSIGLIO" in riga["nome"]
        controlla(not girato or per_id[riga["id"]]["lettura"] != "leggibile", f"{dove}: girato alla Presidenza, non pagato")
    for fondo in fondi:
        dove, lettura = fondo["id"], fondo["lettura"]
        controlla(lettura in LETTURE, f"{dove}: lettura sconosciuta")
        controlla(bool(fondo["prova_legame"]), f"{dove}: manca la prova del legame")
        controlla(fondo["legame"] != "diretto" or " p. " in fondo["prova_legame"], f"{dove}: legame diretto senza pagina")
        controlla((lettura == "senza capitolo") == (fondo["legame"] == "nessuno"), f"{dove}: legame e lettura discordano")
        ha_esito = lettura == "da ripartire o tolto"
        controlla(fondo["esito"] in ESITI if ha_esito else not fondo["esito"], f"{dove}: esito assente o di troppo")
        controlla((dove in somme) == (lettura not in SENZA_CONTO and dove not in RIGA_VUOTA), f"{dove}: conto assente o di troppo")
        controlla((fondo["pagato_mln"] != "") == (lettura == "leggibile"), f"{dove}: pagato scritto dove non si legge")
        if lettura == "leggibile":
            pagato = somme[dove]["pagato_competenza"] + somme[dove]["pagato_residui"]
            controlla(fondo["pagato_mln"] == f"{pagato / 1e8:.3f}", f"{dove}: pagato diverso dai conti")
            controlla(fondo["stanziato_mln"] == f"{somme[dove]['definitivo'] / 1e8:.3f}", f"{dove}: stanziato diverso")
        if fondo["pagato_minimo_mln"]:
            controlla(float(fondo["pagato_minimo_mln"]) <= float(fondo["pagato_massimo_mln"]), f"{dove}: minimo oltre il massimo")


def quota(fondo: dict[str, str]) -> str:
    stanziato, pagato = float(fondo["stanziato_mln"]), float(fondo["pagato_mln"])
    parte = pagato / stanziato
    return "90% o più" if parte >= 0.9 else "dal 50 al 90%" if parte >= 0.5 else "dal 2 al 50%" if parte >= 0.02 else "meno del 2%"


def verifica_tagli(tagli: list[dict[str, str]], fondi: list[dict[str, str]]) -> None:
    """Il decreto di variazione del 2008: 91 capitoli perdono soldi, 2 ne ricevono."""
    controlla(len({(r["ministero"], r["capitolo"]) for r in tagli}) == len(tagli), "tagli_2008.csv: capitoli ripetuti")
    tolti = [int(r["variazione"]) for r in tagli if int(r["variazione"]) < 0]
    dati = {f"{r['ministero']}-{r['capitolo']}": int(r["variazione"]) for r in tagli if int(r["variazione"]) > 0}
    controlla((len(tolti), sum(tolti)) == (91, -171_855_000_000), "tagli_2008.csv: il totale tolto non torna")
    controlla(dati == {"080-1321": 70_250_000_000, "020-3076": 11_500_000_000}, "tagli_2008.csv: chi riceve non torna")
    seguiti = {r["id_fondo"] for r in tagli if r["id_fondo"]}
    citati = {f["id"] for f in fondi if "DL 93/2008 (articolo 5)" in f["nota"]}
    controlla(seguiti == citati, "tagli_2008.csv e fondi.csv non indicano gli stessi fondi")


def tabelle(fondi: list[dict[str, str]]) -> list[str]:
    """Le righe delle tabelle del README che si ricavano dai dati."""
    periodi = ("2008-2014", "2015-2018", "2019-2025")
    conta: Counter[tuple[str, str]] = Counter()
    soldi: Counter[tuple[str, str]] = Counter()
    for fondo in fondi:
        quando = periodo(int(fondo["manovra"]))
        conta[fondo["lettura"], quando] += 1
        conta[fondo["esito"], quando] += 1
        if fondo["lettura"] == "leggibile":
            conta[quota(fondo), quando] += 1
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


def rileggi(anni: list[dict[str, str]], file: dict[str, dict[str, Any]], cartella: Path) -> int:
    """Confronta ogni cifra di fondi_anni.csv con il PDF da cui viene."""

    def uno(nome: str) -> list[dict[str, Any]]:
        pdf = cartella / nome
        controlla(hashlib.sha256(pdf.read_bytes()).hexdigest() == file[nome]["sha256"], f"{nome}: SHA-256 diverso")
        return leggi(nome, testo_pdf(pdf))

    chiave = ("file", "pagina", "capitolo", "piano", "ex_ministero")
    with ThreadPoolExecutor(6) as gruppo:
        lette = {tuple(r[k] for k in chiave): r for righe in gruppo.map(uno, sorted({a["file"] for a in anni})) for r in righe}
    celle = 0
    for riga in anni:
        letta = lette.get(tuple(riga[k] for k in chiave))
        if letta is None:
            raise ErroreRicerca(f"{riga['id']} {riga['file']} p. {riga['pagina']}: riga assente nel PDF")
        for campo in IMPORTI:
            controlla(int(riga[campo]) == letta[campo], f"{riga['id']} {riga['file']} p. {riga['pagina']}: {campo} diverso")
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
    verifica_tagli(tabella("tagli_2008.csv"), fondi)
    testo = (QUI / "README.md").read_text(encoding="utf-8")
    for riga in tabelle(fondi):
        controlla(riga in testo, f"README.md: manca la riga {riga}")
    print(f"fondi: {len(fondi)}, righe dei conti: {len(anni)}, tabelle del README uguali ai dati")
    if args.scarica:
        scarica(file)
    if args.pdf:
        print(f"cifre rilette dai PDF e uguali: {rileggi(anni, file, args.cartella)}")


if __name__ == "__main__":
    main()
