"""Offline verification of the MIT CNIT 2024–2025 report, section I.1.1."""

import argparse
import hashlib
import re
import subprocess
from decimal import ROUND_HALF_UP, Decimal
from pathlib import Path

SHA256 = "b9ed823776fd08ccffba884824cb01c2378f75844537be6e3d454ec588d0d090"
SIZE = 12_005_850
AMOUNT = r"(\d{1,3}(?:\.\d{3})*,\d{3})"
SHARE = r"\((\d{1,3},\d)%\)"


def number(text: str) -> Decimal:
    return Decimal(text.replace(".", "").replace(",", "."))


def rounded(value: Decimal) -> Decimal:
    return value.quantize(Decimal("0.1"), rounding=ROUND_HALF_UP)


def reconcile(summary: str, table: str) -> None:
    if not (
        "sostenute nel 2024 dalle Amministrazioni Centrali" in summary
        and "Tab. I.1.1.4-" in table
        and "Stato per singola Amministrazione Centrale - Anno 2024" in table
        and "Milioni di euro a prezzi correnti" in table
    ):
        raise ValueError("Anno, perimetro o unità inattesi")

    figures = re.findall(
        rf"spesa complessiva pari a {AMOUNT} milioni di euro, dei quali {AMOUNT}\s+"
        rf"{SHARE} di parte corrente e {AMOUNT} {SHARE} in conto capitale",
        summary,
    )
    rows = re.findall(r"^\s*Spesa complessiva\s+([0-9., \t]+)$", table, re.MULTILINE)
    if len(figures) != 1 or len(rows) != 1:
        raise ValueError("Sintesi o riga totale mancante o ripetuta")

    total, current, current_share, capital, capital_share = map(number, figures[0])
    if total <= 0 or current + capital != total:
        raise ValueError("Totale non riconciliato")
    if [rounded(x * 100 / total) for x in (current, capital)] != [
        current_share,
        capital_share,
    ]:
        raise ValueError("Quote non riconciliate")

    cells = rows[0].split()
    if len(cells) != 9 or not all(
        re.fullmatch(r"\d{1,3}(?:\.\d{3})*,\d", x) for x in cells
    ):
        raise ValueError("Colonne o precisione inattese")
    # Each group is direct spending, contributions, total. Do not sum rounded cells.
    if [number(x) for x in cells[2::3]] != [
        rounded(x) for x in (current, capital, total)
    ]:
        raise ValueError("Tabella I.1.1.4 incoerente con la sintesi")


def check_pdf(path: Path) -> None:
    if path.stat().st_size != SIZE:
        raise ValueError("Dimensione PDF inattesa")
    data = path.read_bytes()
    if hashlib.sha256(data).hexdigest() != SHA256:
        raise ValueError("SHA-256 del PDF inatteso")

    def page(index: int) -> str:
        return subprocess.check_output(
            [
                "pdftotext",
                "-layout",
                "-enc",
                "UTF-8",
                "-f",
                str(index),
                "-l",
                str(index),
                "-",
                "-",
            ],
            input=data,
            timeout=30,
        ).decode("utf-8")

    # Printed pages 23 and 31 follow an unnumbered cover.
    reconcile(page(24), page(32))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("pdf", type=Path)
    try:
        check_pdf(parser.parse_args().pdf)
    except (ValueError, OSError, subprocess.SubprocessError) as exc:
        parser.exit(1, f"Verifica CNIT fallita: {exc}\n")
    print("CNIT 2024–2025: sintesi e tabella I.1.1.4 riconciliate.")
