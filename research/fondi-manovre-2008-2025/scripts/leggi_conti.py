"""Legge i conti consuntivi della Ragioneria (PDF) e restituisce una riga per capitolo o piano di gestione.

I numeri sono copiati dal PDF, mai calcolati. La posizione delle colonne si ricava dalla
testata RESIDUI / COMPETENZA / CASSA di ogni pagina, quindi serve il testo con `-layout`.
"""

from __future__ import annotations

import re
import subprocess
from decimal import Decimal
from pathlib import Path
from typing import Any

# Codice di oggi per i ministeri scritti per esteso nei nomi dei file 2019-2021.
MINISTERI = {
    "economia-e-finanze": "020",
    "sviluppo-economico": "030",
    "lavoro-e-politiche-sociali": "040",
    "giustizia": "050",
    "affari-esteri-e-cooperazione-internazion": "060",
    "istruzione-universit-e-ricerca": "070",
    "istruzione-universit": "070",
    "interno": "080",
    "ambiente-e-tutela-del-territorio-e-del-m": "090",
    "transizione-ecologica": "090",
    "infrastrutture-e-trasporti": "100",
    "infrastrutture-e-mobilit": "100",
    "universit-e-ricerca": "110",
    "difesa": "120",
    "politiche-agricole-alimentari-e-forestal": "130",
    "beni-e-attivit-culturali": "140",
    "cultura": "140",
    "salute": "150",
    "turismo": "160",
}
# Etichetta stampata -> (campo della tabella, colonna del PDF).
CAMPI = {
    ("INIZ.", "competenza"): "iniziale",
    ("VARIAZ.", "competenza"): "variazioni",
    ("P. DEF.", "competenza"): "definitivo",
    ("PAGATO", "competenza"): "pagato_competenza",
    ("PAGATO", "residui"): "pagato_residui",
    ("RIM. PG.", "competenza"): "da_pagare",
    ("EC/MSP", "competenza"): "economie",
    ("EC/MSP", "residui"): "economie_residui",
    ("RS31/12", "residui"): "residui_finali",
}
IMPORTI = tuple(CAMPI.values())
ETICHETTA = re.compile(r"(?<!\S)(INIZ\.|VARIAZ\.|P\. DEF\.|PAGATO|RIM\. PG\.|TOTALE|EC/MSP|RS31/12)(?=\s|$)")
NUMERO = re.compile(r"(?<!\S)-?\d{1,3}(?:\.\d{3})*,\d\d(?!\S)")
CIFRA_GUASTA = re.compile(r"(?<!\S)(?=\S*\d)[\dA-Za-z.,-]*,[\dA-Za-z]{2}(?!\S)")
TITOLO = "CONSUNTIVO PER CAPITOLI/PIANI DI GESTIONE"


def centesimi(testo: str) -> int:
    return int(Decimal(testo.replace(".", "").replace(",", ".")) * 100)


def testo_pdf(pdf: Path) -> str:
    esito = subprocess.run(["pdftotext", "-layout", str(pdf), "-"], check=True, capture_output=True)
    return esito.stdout.decode("utf-8", errors="replace")


def leggi(nome_file: str, testo: str) -> list[dict[str, Any]]:
    """Le righe di un conto; `nome_file` è quello del manifest, per esempio `2016_080.pdf`."""
    anno, resto = nome_file.removesuffix(".pdf").split("_", 1)
    ministero = MINISTERI.get(resto, resto)
    titolo = TITOLO if TITOLO in testo else "CONSUNTIVO PER CAPITOLI"  # fino al 2010 non ci sono i piani
    righe: list[dict[str, Any]] = []
    capitolo = ""
    for pagina, contenuto in enumerate(testo.split("\f"), 1):
        linee = contenuto.split("\n")
        if not any(titolo in linea for linea in linee[:8]):
            continue
        testata = next((x for x in linee if "RESIDUI" in x and "COMPETENZA" in x and "CASSA" in x), None)
        if testata is None:
            continue
        fine = {nome: testata.index(nome.upper()) + len(nome) for nome in ("residui", "competenza", "cassa")}
        corrente: dict[str, Any] | None = None
        colonna = 0
        for linea in linee:
            if linea.startswith("VARIAZIONI") or linea.strip().startswith("NOTE"):
                break
            etichetta = next((m for m in ETICHETTA.finditer(linea) if m[1] == "INIZ."), None)
            if etichetta:
                colonna = etichetta.start()
                numero = re.match(r"\s{0,8}(\d{1,4})\s+(\S.*?)\s*$", linea[: etichetta.start()])
                corrente = None
                if numero:
                    piano = ""
                    if len(numero[1]) == 4:
                        capitolo = numero[1]
                    else:
                        piano = str(int(numero[1]))
                    corrente = {
                        "anno": anno,
                        "ministero": ministero,
                        "capitolo": capitolo,
                        "piano": piano,
                        "ex_ministero": "",
                        "file": nome_file,
                        "pagina": str(pagina),
                        **dict.fromkeys(IMPORTI, 0),
                    }
                    righe.append(corrente)
            elif corrente is not None:
                # Le note a sinistra possono contenere «TOTALE» o «EC/MSP»: vale solo la colonna giusta.
                etichetta = next((m for m in ETICHETTA.finditer(linea) if abs(m.start() - colonna) <= 4), None)
            if corrente is None:
                continue
            sinistra = linea[: etichetta.start()] if etichetta else linea
            ex = re.search(r"\(ex [^)]*\)", sinistra)  # 2008: ministeri accorpati, stesso numero in due
            if ex:
                corrente["ex_ministero"] = ex[0][4:-1]
            if etichetta:
                for parola in CIFRA_GUASTA.finditer(linea, etichetta.end()):
                    if not NUMERO.fullmatch(parola[0]):
                        raise ValueError(f"{nome_file} p. {pagina}: importo illeggibile {parola[0]!r}")
                for valore in NUMERO.finditer(linea, etichetta.end()):
                    vicina = min(fine, key=lambda nome: abs(fine[nome] - valore.end()))
                    campo = CAMPI.get((etichetta[1], vicina))
                    if campo:
                        corrente[campo] = centesimi(valore[0])
    return righe
