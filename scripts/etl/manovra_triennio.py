#!/usr/bin/env python3
"""Study «Dove vanno i soldi della manovra 2027-2029».

Reads the official documents of the Chamber of Deputies, pinned by SHA-256 in
scripts/etl/specs/manovra-2027-2029.source.json: the «Nota di variazioni» (the
State budget after the Chamber's amendments), the Government's bill with the
same tables, the approved text, and the sitting where the agendas that assign
the fund of paragraphs 875-877 were accepted.

The tables are read with pdftotext -layout, because their columns carry the
meaning. Nothing is published when a sum differs from its printed total by one
euro, when a quoted amount is missing from its paragraph, or when an amount of
a beneficiary is not on the page it cites.
Repaid loans are taken out programme by programme, so that every mission compares
with the final spending of the year before.

Outputs: a typed receipt in the repository and the full payload in Supabase.
"""

from __future__ import annotations

import argparse
import csv
import hashlib
import json
import re
import subprocess
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[2]
GEN = ROOT / "src/data/generated"
SPEC = ROOT / "scripts/etl/specs/manovra-2027-2029.source.json"
OUTPUT = GEN / "manovra-2027-2029.json"
RECEIPT = GEN / "manovra-2027-2029.receipt.json"
YEARS = (2027, 2028, 2029)
NUM = r"(-|<<|-?\d{1,3}(?:\.\d{3})*)"
ROW = re.compile(rf"^(\s*)(\S.*?)\s{{2,}}{NUM}\s{{2,}}{NUM}\s{{2,}}{NUM}\s*$")
CATEGORIES = {"feste", "chiese", "sport", "strade", "verde", "edifici", "scuola", "sociale", "salute", "cultura", "sicurezza", "generica", "altro"}
TYPES = {"comune", "associazione", "religioso", "sport", "stato", "sanita", "scuola", "impresa"}


class ManovraError(Exception):
    """A document does not match its lock, or its numbers do not add up."""


def euro(text: str) -> int:
    return 0 if text in ("-", "<<") else int(text.replace(".", ""))


def squash(text: str) -> str:
    return re.sub(r"\s+", " ", text).strip()


def add(rows: list[list[int]]) -> list[int]:
    return [sum(row[i] for row in rows) for i in range(3)]


# The bill prints the Government's text on the left and the approved one on the
# right: the paragraphs are read from the right column only (points, A4 page).
RIGHT_COLUMN = ["-l", "400", "-x", "292", "-y", "88", "-W", "303", "-H", "740"]
# The Official Gazette prints the articles on two columns, up to the first tables.
GAZETTE_COLUMNS = [["-l", "248", "-x", x, "-y", "68", "-W", width, "-H", "690"] for x, width in (("60", "239"), ("299", "240"))]


def extract(entry: dict[str, Any], options: list[str] | None = None) -> list[str]:
    path = ROOT / entry["path"]
    if hashlib.sha256(path.read_bytes()).hexdigest() != entry["sha256"]:
        raise ManovraError(f"{entry['path']}: SHA-256 diverso dal source lock")
    return subprocess.run(["pdftotext", "-layout", *(options or []), str(path), "-"], check=True, capture_output=True).stdout.decode("utf-8").split("\f")


def read_documents(spec: dict[str, Any]) -> dict[str, list[str]]:
    """The extraction is the slow step (596 and 1,000 pages): one process per document."""
    with ThreadPoolExecutor(3) as pool:
        jobs = {key: pool.submit(extract, entry) for key, entry in spec["artefacts"].items() if entry["path"].endswith(".pdf") and key != "legge"}
        jobs["articolato"] = pool.submit(extract, spec["artefacts"]["testo"], RIGHT_COLUMN)
        columns = [pool.submit(extract, spec["artefacts"]["legge"], options) for options in GAZETTE_COLUMNS]
        return {key: job.result() for key, job in jobs.items()} | {"legge": due_colonne(*(c.result() for c in columns))}


def due_colonne(left: list[str], right: list[str]) -> list[str]:
    """Reading order of a page printed on two columns."""
    return [column for page in zip(left, right, strict=True) for column in page]


# ── Tables of the budget ──────────────────────────────────────────────────


def parse_azioni(pages: list[str]) -> list[dict[str, Any]]:
    """Missions, programmes and actions; every level must add up to the one above."""
    rows: list[dict[str, Any]] = []
    for index, page in enumerate(pages):
        if "BILANCIO PER AZIONI" not in page:
            continue
        body = False
        for line in page.split("\n"):
            if re.search(r"integrato 2027\s+integrato 2028", line):
                body = True
            elif body and line.strip():
                match = ROW.match(line)
                if match:
                    rows.append({"name": match[2], "v": [euro(match[k]) for k in (3, 4, 5)], "page": index + 1})
                elif rows and not re.match(r"\s*(XIX LEG|Atti Parl|\(\*\))", line):
                    rows[-1]["name"] += " " + line.strip()
    missions: list[dict[str, Any]] = []
    total: list[int] | None = None
    ministry: str | None = None
    for row in rows:
        name = squash(row["name"])
        code = re.search(r"\((\d+)(?:\.(\d+))?\)$", name)
        label = name[: code.start()].strip() if code else name
        if name.upper().startswith("TOTAL"):
            total = row["v"]
        elif code and not code[2]:
            missions.append({"code": int(code[1]), "label": label, "v": row["v"], "page": row["page"], "programmi": []})
        elif code:
            ministry = None
            missions[-1]["programmi"].append({"code": f"{code[1]}.{code[2]}", "label": label, "v": row["v"], "page": row["page"], "azioni": []})
        else:
            programme = missions[-1]["programmi"][-1]
            # The two programmes shared by every Ministry print a subtotal for each.
            if programme["code"] in ("32.2", "32.3") and name.startswith("MINISTERO "):
                ministry = name
            else:
                programme["azioni"].append({"label": name, "v": row["v"], **({"ministero": ministry} if ministry else {})})
    if total is None:
        raise ManovraError("bilancio per azioni: totale assente")
    for mission in missions:
        if add([p["v"] for p in mission["programmi"]]) != mission["v"]:
            raise ManovraError(f"missione {mission['code']}: i programmi non danno il totale")
        for programme in mission["programmi"]:
            if add([a["v"] for a in programme["azioni"]]) != programme["v"]:
                raise ManovraError(f"programma {programme['code']}: le azioni non danno il totale")
    if add([m["v"] for m in missions]) != total:
        raise ManovraError("le missioni non danno il totale del bilancio")
    return missions


def parse_rimborsi(pages: list[str]) -> dict[str, dict[str, Any]]:
    """Repaid loans (title III) by programme, from the estimates of each Ministry.

    They are not only in mission 34: Regions, Comuni, universities and others repay loans too.
    The second column of each year is what the Nota changes: it must be empty, because the
    comparison with the Government's text takes the same amounts from both sides.
    """
    out: dict[str, dict[str, Any]] = {}
    code: str | None = None
    for index, page in enumerate(pages):
        if "Fattore Legislativo e adeguamento al Fabbisogno per programma" not in page:
            continue
        for line in page.split("\n"):
            programme = re.search(r"\((\d+\.\d+)\)", line)
            if programme:
                code = programme[1]
            if not line.strip().startswith("Rimborso passività finanziarie"):
                continue
            numbers = [euro(n) for n in re.findall(r"(?<!\S)(?:<<|-?\d{1,3}(?:\.\d{3})*)(?!\S)", line)]
            if code is None or len(numbers) != 6:
                raise ManovraError(f"rimborso prestiti, pagina {index + 1}: riga illeggibile")
            if any(numbers[1::2]):
                raise ManovraError(f"programma {code}: il rimborso dei prestiti è cambiato rispetto al testo del Governo")
            row = out.setdefault(code, {"v": [0, 0, 0], "page": index + 1})
            row["v"] = add([row["v"], numbers[0::2]])
    return out


def assign_rimborsi(missions: list[dict[str, Any]], rimborsi: dict[str, dict[str, Any]], total: list[int]) -> None:
    """Final spending of a mission is its total less its own repayments, which must rebuild title III."""
    programmes = {p["code"]: p for m in missions for p in m["programmi"]}
    if set(rimborsi) - set(programmes):
        raise ManovraError(f"rimborso prestiti: programmi sconosciuti {sorted(set(rimborsi) - set(programmes))}")
    if add([r["v"] for r in rimborsi.values()]) != total:
        raise ManovraError("rimborso prestiti: i programmi non danno il titolo III")
    for code, programme in programmes.items():
        row = rimborsi.get(code, {"v": [0, 0, 0], "page": None})
        if any(r > v for r, v in zip(row["v"], programme["v"])):
            raise ManovraError(f"programma {code}: rimborso maggiore dello stanziamento")
        programme["rimborso"], programme["rimborsoPagina"] = row["v"], row["page"]


def parse_categorie(pages: list[str], allegato: str) -> list[dict[str, Any]]:
    """Economic categories (annexes A/2 and A/3, competence): last column, three years."""
    out: list[dict[str, Any]] = []
    for page in pages:
        if "BILANCIO DI COMPETENZA TRIENNALE" not in page or not re.search(rf"ALLEGATO {allegato}\b", page):
            continue
        titolo, block, label = "", [], []
        for line in page.split("\n"):
            head = re.match(r"\s*(TITOLO [IVX]+) - ", line)
            if head:
                titolo = head[1]
                block, label = [], []
                continue
            value = re.search(rf"\b(2027|2028|2029)\s+{NUM}\s+{NUM}\s+{NUM}\s*$", line)
            if not titolo:
                continue
            if not value:
                if line.strip() and not block:
                    label = [line.strip()] if not out or "RISCOSSIONE" not in line else []
                continue
            if value[1] == "2027":
                label = [line[: value.start()].strip()]
                block = []
            elif line[: value.start()].strip():
                label.append(line[: value.start()].strip())
            block.append([euro(value[k]) for k in (2, 3, 4)])
            if any(a + b != c for a, b, c in block[-1:]):
                raise ManovraError(f"{allegato} {label}: le due sezioni non danno l'integrato")
            if value[1] == "2029":
                out.append({"titolo": titolo, "label": squash(" ".join(label)), "v": [row[2] for row in block]})
    return out


def check_titles(rows: list[dict[str, Any]], final: str) -> list[int]:
    totals = [r for r in rows if r["label"].startswith("TOTALE") and not r["label"].startswith(final)]
    grand = next((r for r in rows if r["label"].startswith(final)), None)
    for total in totals:
        parts = [r["v"] for r in rows if r["titolo"] == total["titolo"] and not r["label"].startswith("TOTALE")]
        if add(parts) != total["v"]:
            raise ManovraError(f"{total['titolo']}: le categorie non danno il totale")
    if grand is None or add([t["v"] for t in totals]) != grand["v"]:
        raise ManovraError(f"{final}: i titoli non danno il totale")
    return grand["v"]


def parse_imposte(pages: list[str]) -> list[dict[str, Any]]:
    """Taxes by voting unit (title I): Government column (third) and final column (last)."""
    out: dict[str, dict[str, Any]] = {}
    current: str | None = None
    for page in pages:
        if "STATO DI PREVISIONE DELL'ENTRATA" not in page or "Unità di" not in page:
            continue
        for line in page.split("\n"):
            head = re.match(r"\s*(1\.[12]\.\d+)\s{2,}(\S.*?)(?:\s{2,}|$)", line)
            if head:
                current = head[1]
                out.setdefault(current, {"id": current, "label": squash(head[2]), "governo": [], "camera": []})
            elif re.match(r"\s*[2-9]\.\d\.\d+\s", line) or "RIEPILOGO" in line.upper():
                current = None
            if not current:
                continue
            values = re.search(r"\bCP (20\d\d)\s+(.*)$", line)
            if values:
                numbers = [euro(n) for n in re.findall(r"(?<!\S)(?:<<|-?\d{1,3}(?:\.\d{3})*)(?!\S)", values[2])]
                if len(numbers) != 8:
                    raise ManovraError(f"imposta {current}: colonne inattese")
                out[current]["governo"].append(numbers[2])
                out[current]["camera"].append(numbers[7])
            tail = re.match(r"\s*([a-zà-ù'’][^\d]*?)\s{2,}(?:C[PS]\b|\d)", line)
            if tail and not head and len(out[current]["camera"]) <= 1:
                out[current]["label"] += " " + squash(tail[1])
    rows = [row for row in out.values() if any(row["governo"]) or any(row["camera"])]
    if any(len(row["camera"]) != 3 for row in rows):
        raise ManovraError("imposte: anni mancanti")
    return rows


PA_ROWS = {
    "tributarie": "Tributarie", "contributi": "Contributi sociali", "entrate": "Totale entrate finali", "pensioni": "Pensioni",
    "altrePrestazioni": "Altre prestazioni sociali", "personale": "Redditi da lavoro dipendente", "consumi": "Consumi intermedi",
    "sanita": "di cui: Spesa sanitaria", "interessi": "Interessi passivi", "investimenti": "Investimenti fissi lordi",
    "spese": "Totale spese finali", "saldo": "Indebitamento netto", "pil": "PIL nominale",
}


def parse_conto_pa(pages: list[str]) -> dict[str, list[int]]:
    """General government account 2025-2029, millions of euro, before the budget law."""
    page = next((p for p in pages if "Conto economico della PA a legislazione vigente" in p and "PIL nominale" in p and "Raffronto" not in p), None)
    if page is None:
        raise ManovraError("conto della PA: tabella assente")
    out: dict[str, list[int]] = {}
    for key, label in PA_ROWS.items():
        line = next((l for l in page.split("\n") if l.strip().startswith(label + " ")), "")
        values = [int(n.replace(".", "")) for n in re.findall(r"(?<!\S)-?\d{1,3}(?:\.\d{3})+(?!\S)", line)]
        if len(values) != 5:
            raise ManovraError(f"conto della PA: {label} illeggibile")
        out[key] = values
    for i in range(5):
        if abs(out["entrate"][i] - out["spese"][i] - out["saldo"][i]) > 2:
            raise ManovraError("conto della PA: entrate meno spese non danno il saldo")
    return out


# ── Budget law of the year before (RGS workbook) ──────────────────────────


def read_workbook(entry: dict[str, Any]) -> dict[str, list[tuple[str, float, float]]]:
    """Label, 2026 and 2027 on an accrual basis («CP») from the tables of the «Bilancio in breve»."""
    import openpyxl

    path = ROOT / entry["path"]
    if hashlib.sha256(path.read_bytes()).hexdigest() != entry["sha256"]:
        raise ManovraError(f"{entry['path']}: il file non è quello bloccato")
    book = openpyxl.load_workbook(path, data_only=True)
    out: dict[str, list[tuple[str, float, float]]] = {}
    # Every year takes two columns (accrual and cash, or value and share): the header is checked, not assumed.
    for name in ("Tav. 2.1", "Tav. A.1", "Tav. A.2", "Tav. A.3"):
        rows = [tuple(row) for row in book[name].iter_rows(values_only=True)]
        first = next((i for row in rows for i, v in enumerate(row) if v == 2026), None)
        if first is None:
            raise ManovraError(f"{name}: anno 2026 assente")
        second = first + 2
        if not any(len(row) > second and row[first] == 2026 and row[second] == 2027 for row in rows):
            raise ManovraError(f"{name}: colonne degli anni inattese")
        found = []
        for row in rows:
            label = next((v for v in row[:first] if isinstance(v, str)), None)
            if label and isinstance(row[first], (int, float)) and row[first] != 2026:
                found.append((squash(label), row[first], row[second]))
        out[name] = found
    return out


def same(text: str) -> str:
    return re.sub(r"[^a-z]", "", re.sub(r"[àèéìòù]", lambda c: {"à": "a", "è": "e", "é": "e", "ì": "i", "ò": "o", "ù": "u"}[c[0]], text.lower()))


def compare_last_year(tables: dict[str, list[tuple[str, float, float]]], missioni: list[dict[str, Any]], categorie: list[dict[str, Any]], imposte: list[dict[str, Any]]) -> dict[str, Any]:
    """2026, and 2027 as the 2026 law foresaw it, on the same lines as the new budget."""
    pair = lambda row: [round(row[1]), round(row[2])]

    def one(name: str, label: str) -> list[int]:
        rows = [r for r in tables[name] if same(r[0]) == same(label)]
        if len(rows) != 1:
            raise ManovraError(f"{name}: «{label}» trovata {len(rows)} volte")
        return pair(rows[0])

    def total(rows: list[list[int]], expected: list[int], where: str) -> None:
        if any(sum(r[i] for r in rows) != expected[i] for i in (0, 1)):
            raise ManovraError(f"{where}: le righe non danno il totale")

    entrate, spese = one("Tav. A.1", "ENTRATE FINALI"), one("Tav. A.2", "SPESE FINALI")
    # A.3 is printed in millions with six decimals: back to the euro.
    missions = {same(label): [round(a * 1e6), round(b * 1e6)] for label, a, b in tables["Tav. A.3"]}
    by_code = {}
    for mission in missioni:
        if same(mission["label"]) not in missions:
            raise ManovraError(f"missione {mission['code']}: assente nella legge di bilancio 2026")
        by_code[str(mission["code"])] = missions[same(mission["label"])]
    total(list(by_code.values()), spese, "missioni 2026")

    lines = [None if row["label"].upper().startswith("TOTALE") else one("Tav. A.2", row["label"]) for row in categorie]
    total([r for r in lines if r], spese, "categorie 2026")

    # Recurring taxes come first, one-off ones after the second heading: some names appear in both.
    section, printed = "", {}
    for row in tables["Tav. A.1"]:
        name = same(row[0])
        if name in ("entratericorrenti", "entratenonricorrenti"):
            section = "1.1" if name == "entratericorrenti" else "1.2"
        elif name == "entrateextratributarie":
            break
        elif section:
            printed[(section, name)] = pair(row)
    taxes = {}
    for tax in imposte:
        key = (tax["id"][:3], same(tax["label"]))
        if key not in printed:
            raise ManovraError(f"imposta {tax['id']}: assente nella legge di bilancio 2026")
        taxes[tax["id"]] = printed[key]
    total(list(taxes.values()), one("Tav. A.1", "Entrate tributarie"), "imposte 2026")
    return {"entrateFinali": entrate, "speseFinali": spese, "rimborsoDebito": one("Tav. 2.1", "Rimborso passività finanziarie"), "missioni": by_code, "categorieSpese": lines, "imposte": taxes}


REGION_CODES = {
    "PIEMONTE": "01", "VALLE D'AOSTA": "02", "LOMBARDIA": "03", "PA BOLZANO": "04", "PA TRENTO": "04", "VENETO": "05",
    "FRIULI VENEZIA GIULIA": "06", "LIGURIA": "07", "EMILIA-ROMAGNA": "08", "TOSCANA": "09", "UMBRIA": "10", "MARCHE": "11",
    "LAZIO": "12", "ABRUZZO": "13", "MOLISE": "14", "CAMPANIA": "15", "PUGLIA": "16", "BASILICATA": "17", "CALABRIA": "18",
    "SICILIA": "19", "SARDEGNA": "20",
}


def parse_allegato4(pages: list[str]) -> list[dict[str, Any]]:
    page = next((p for p in pages if "(Articolo 1, comma 345)" in p), "")
    rows, total = [], None
    for line in page.split("\n"):
        match = re.match(r"\s*([A-Z][A-Z' \-]+?)\s{2,}([\d.]+)\s{2,}([\d.]+)\s*$", line)
        if match and match[1] == "TOTALE":
            total = [euro(match[2]), euro(match[3])]
        elif match:
            rows.append({"label": match[1], "regione": REGION_CODES[match[1]], "medici": euro(match[2]), "comparto": euro(match[3])})
    if len(rows) != 21 or total is None:
        raise ManovraError("allegato 4: righe mancanti")
    for key, expected in zip(("medici", "comparto"), total):
        # The act rounds each row to the euro: the printed total may differ by a few euros.
        if abs(sum(r[key] for r in rows) - expected) > 10:
            raise ManovraError(f"allegato 4: {key} non torna")
    return rows


# ── Paragraphs and beneficiaries ──────────────────────────────────────────


def commi_index(pages: list[str]) -> dict[str, dict[str, Any]]:
    """Text of each paragraph with the page where it starts. Hyphenated line ends are joined."""
    found: dict[str, dict[str, Any]] = {}
    expected, current = 1, None
    for index, page in enumerate(pages):
        for line in page.split("\n"):
            clean = line.strip()
            if re.match(r"(Atti Parlamentari|XIX LEGISLATURA|A\.C\. 3174|ex Art\.)", clean):
                continue
            match = re.match(r"(\d{1,3})\. ?(?=[A-ZÈÀ«])", clean)
            if match and int(match[1]) == expected:
                current = match[1]
                found[current] = {"page": index + 1, "text": ""}
                expected += 1
            if current:
                text = found[current]["text"]
                found[current]["text"] = text[:-1] + clean if text.endswith("-") else f"{text} {clean}"
    return found


def check_legge(law: dict[str, dict[str, Any]], expected: int, cited: dict[str, list[str]]) -> None:
    """The final edit of the act rewrites words and moves a few paragraphs: every cited one must keep its number and its amounts."""
    if len(law) != expected:
        raise ManovraError(f"legge pubblicata: {len(law)} commi letti")
    amounts = lambda text: set(re.findall(r"(?<![\d.,])(?:\d{1,3}(?:\.\d{3})+|\d[\d,]*(?= (?:milion|miliard)))", squash(text)))
    for number, quotes in cited.items():
        missing = amounts(" ; ".join(quotes)) - amounts(law[number]["text"])
        if missing:
            raise ManovraError(f"legge pubblicata, comma {number}: {sorted(missing)} assente")


def flat(text: str) -> str:
    return re.sub(r"[\s\-]+", "", text)


def check_quotes(text: str, quotes: list[str], where: str) -> None:
    for quote in quotes:
        if flat(quote) not in flat(text):
            raise ManovraError(f"{where}: «{quote}» non è nel testo")


def number_forms(mln: float) -> set[str]:
    """How the act may write an amount given in millions of euro."""
    exact = round(mln * 1_000_000)
    forms = {f"{exact:,}".replace(",", ".")}
    short = f"{mln:,.6f}".rstrip("0").rstrip(".")
    forms.add(short.replace(",", "X").replace(".", ",").replace("X", "."))
    return forms


def check_measure(measure: dict[str, Any], text: str) -> None:
    where = f"comma {measure['comma']}"
    check_quotes(text, measure["quotes"], where)
    joined = " ".join(measure["quotes"])
    parts = measure.get("parti") or [measure["anni"]]
    for i, total in enumerate(measure["anni"]):
        if total is not None and abs(sum(p[i] or 0 for p in parts) - total) > 1e-6:
            raise ManovraError(f"{where}: le parti non danno il totale del {YEARS[i]}")
    for part in parts:
        for value in part:
            if value and not any(re.search(rf"(?<![\d.,]){re.escape(f)}(?![\d]|[.,]\d)", joined) for f in number_forms(value)):
                raise ManovraError(f"{where}: {value} non è nella frase citata")


def cent_forms(cent: int) -> set[str]:
    whole, rest = divmod(cent, 100)
    text = f"{whole:,}".replace(",", ".")
    return {f"{text},{rest:02d}"} if rest else {text, str(whole)}


def read_beneficiari(rows: list[dict[str, str]], pages: list[str]) -> list[dict[str, Any]]:
    out = []
    for index, row in enumerate(rows):
        page = int(row["pagina"])
        text = " ".join(pages[page - 1 : page + 1])
        amounts = [int(row[k]) if row[k] else None for k in ("cent2027", "cent2028")]
        where = f"ordine del giorno {row['odg']}, pagina {page}, {row['beneficiario']}"
        if row["tipo"] not in TYPES or not any(amounts):
            raise ManovraError(f"{where}: riga incompleta")
        if row["categoria"] not in CATEGORIES or (row["categoria"] == "generica") != (row["generica"] == "1"):
            raise ManovraError(f"{where}: categoria {row['categoria']!r} non valida")
        if re.search(r"\S@\S+\.\w|\bIBAN\b|\bIT\d{2}[A-Z]\d|\b\d{11}\b|\b[A-Z]{6}\d{2}[A-Z]\d{2}[A-Z]\d{3}[A-Z]\b", row["beneficiario"] + " " + row["finalita"]):
            raise ManovraError(f"{where}: contiene recapiti o codici da non pubblicare")
        for cent in amounts:
            if cent and not any(re.search(rf"(?<![\d.]){re.escape(f)}(?!\d|\.\d)", text) for f in cent_forms(cent)):
                raise ManovraError(f"{where}: importo {cent / 100} assente dalla pagina")
        out.append({
            "id": index + 1, "odg": int(row["odg"]), "pagina": page, "nome": row["beneficiario"], "tipo": row["tipo"],
            "categoria": row["categoria"], "provincia": row["provincia"] or None, "regione": row["regione"] or None, "istat": row["istat"] or None,
            "ministero": row["ministero"], "finalita": row["finalita"], "generica": row["generica"] == "1", "cent": amounts,
        })
    return out


def read_punti(rows: list[dict[str, str]], beneficiari: list[dict[str, Any]]) -> dict[str, dict[str, Any]]:
    """Map points of the Comuni in the orders. A beneficiary and its Comune must be in the same Region."""
    punti = {r["istat"]: {"nome": r["nome"], "provincia": r["provincia"], "regione": r["regione"], "x": float(r["x"]), "y": float(r["y"])} for r in rows}
    if set(punti) != {b["istat"] for b in beneficiari if b["istat"]}:
        raise ManovraError("mappa: Comuni e punti non coincidono")
    for b in beneficiari:
        if b["istat"] and punti[b["istat"]]["regione"] != b["regione"]:
            raise ManovraError(f"{b['nome']}: il Comune è in un'altra Regione")
    return punti


GROUPS = {
    "Forza Italia": "Forza Italia - Berlusconi Presidente - PPE", "Fratelli d’Italia": "Fratelli d'Italia", "Lega": "Lega - Salvini Premier",
    "Noi Moderati": "NOI MODERATI (NOI CON L'ITALIA, CORAGGIO ITALIA, UDC E ITALIA AL CENTRO)-MAIE-CENTRO POPOLARE",
}


def check_firmatari(orders: list[dict[str, Any]], roster: dict[str, Any], pages: list[str]) -> dict[int, str]:
    """The sitting prints only the surname of the first signatory: first name and group come from the Chamber's open data."""
    text, out = "\n".join(pages), {}
    for order in orders:
        where = f"ordine del giorno {order['numero']}"
        found = [d for d in roster["deputies"] if d["displayName"] == order["firma"]]
        if len(found) != 1 or found[0]["groupDisplayLabel"] != GROUPS[order["gruppo"]]:
            raise ManovraError(f"{where}: {order['firma']}, {order['gruppo']} non corrisponde all'elenco dei deputati")
        surname = found[0]["lastName"]
        if sum(d["lastName"] == surname for d in roster["deputies"]) != 1:
            raise ManovraError(f"{where}: più deputati si chiamano {surname}")
        if not re.search(rf"9/3174-bis-AR/{order['numero']}\.\s+{re.escape(surname)}[,.]", text, re.IGNORECASE):
            raise ManovraError(f"{where}: {surname} non è il primo firmatario")
        out[order["numero"]] = found[0]["officialPage"]
    return out


def check_figures(text: str, quotes: list[str], where: str) -> None:
    """Every figure shown to the reader must be written in the quoted paragraphs."""
    figures = lambda value: {re.sub(r",0+$", "", n.rstrip(".,")) for n in re.findall(r"\d[\d.,]*", value)}
    missing = figures(text) - figures(" ".join(quotes)) - {str(y) for y in YEARS}
    if missing:
        raise ManovraError(f"{where}: {sorted(missing)} non è nelle frasi citate")


def read_voci(items: list[dict[str, Any]], commi: dict[str, dict[str, Any]], keys: tuple[str, ...]) -> list[dict[str, Any]]:
    """Bonuses and named recipients. `fonti` maps each paragraph to the phrases that support the item."""
    out = []
    for item in items:
        for number, quotes in item["fonti"].items():
            check_quotes(commi[number]["text"], quotes, f"comma {number}")
        quotes = [q for group in item["fonti"].values() for q in group]
        for key in ("valore", "spesa"):
            check_figures(item.get(key) or "", quotes, f"{item['nome']}, {key}")
        first = next(iter(item["fonti"]))
        out.append({k: item.get(k) for k in keys} | {"comma": first, "commi": sorted(item["fonti"], key=int), "pagina": commi[first]["page"]})
    return out


def read_fisco(items: list[dict[str, Any]], commi: dict[str, dict[str, Any]], dossier: list[str]) -> list[dict[str, Any]]:
    """Tax changes. The act often rewrites only the new figure: the old one, and the estimate of revenue, come from the Chamber's dossier."""
    out = []
    for item in items:
        removed, cited = item["gruppo"] == "tolte", item.get("dossier")
        # A proposal the Chamber removed has no paragraph in the act; every other change must have one.
        if item["gruppo"] not in ("meno", "piu", "regole", "tolte") or removed == bool(item["fonti"]) or (removed and not cited):
            raise ManovraError(f"fisco, {item['nome']}: gruppo o fonte non valida")
        for number, quotes in item["fonti"].items():
            check_quotes(commi[number]["text"], quotes, f"comma {number}")
        if cited:
            check_quotes(dossier[cited["page"] - 1], cited["quotes"], f"dossier, pagina {cited['page']}")
        quotes = [q for group in item["fonti"].values() for q in group] + (cited["quotes"] if cited else [])
        for key in ("nome", "testo", "effetto"):
            check_figures(item.get(key) or "", quotes, f"{item['nome']}, {key}")
        first = next(iter(item["fonti"]), None)
        out.append({k: item.get(k) for k in ("gruppo", "nome", "testo", "effetto")} | {
            "comma": first, "commi": sorted(item["fonti"], key=int), "pagina": commi[first]["page"] if first else None, "paginaDossier": cited["page"] if cited else None,
        })
    return out


def read_voto(page: str, number: int, order: int) -> dict[str, Any]:
    """One row of the list of votes: present, voting, abstained, majority, in favour, against, on mission, outcome."""
    rows = re.findall(rf"^\s*{number}\s+Nom\.\s+ODG 9/3174-BIS-A/R/{order}\s+" + r"\s+".join([r"(\d+)"] * 7) + r"\s+(Resp|Appr)\.", page, re.M)
    if len(rows) != 1:
        raise ManovraError(f"votazione {number}: riga dell'ordine del giorno {order} non trovata")
    present, voting, abstained, majority, yes, no, _ = map(int, rows[0][:7])
    passed = rows[0][7] == "Appr"
    if present != voting + abstained or voting != yes + no or passed != (yes >= majority):
        raise ManovraError(f"votazione {number}: i numeri non tornano")
    return {"numero": number, "presenti": present, "favorevoli": yes, "contrari": no, "astenuti": abstained, "esito": "approvato" if passed else "respinto"}


def check_absent(commi: dict[str, dict[str, Any]], words: str) -> None:
    found = [number for number, row in commi.items() if flat(words).lower() in flat(row["text"]).lower()]
    if found:
        raise ManovraError(f"«{words}» è nel testo: commi {found}")


def is_segnalato(bulletin: list[str], pages: dict[str, int], number: str) -> bool:
    """The groups choose which amendments go to the vote: the bulletin prints them in an annex, each closed by «51.02. Name»."""
    if pages["a"] > len(bulletin):
        raise ManovraError("bollettino: allegato degli emendamenti segnalati fuori dal documento")
    return any(re.search(rf"(?<![\d.]){re.escape(number)}\.\s+[A-Z]", page) for page in bulletin[pages["da"] - 1 : pages["a"]])


def read_commissione(item: dict[str, Any], documents: dict[str, list[str]]) -> tuple[dict[str, int], list[dict[str, Any]]]:
    """How the committee dealt with each amendment. «votato»: rejected by its own vote. «chiusura»: rejected with all the rest at the end."""
    rules = item["commissione"]
    for key in ("parere", "voto", "chiusura"):
        rule = rules[key]
        check_quotes(documents[rule["fonte"]][rule["pagina"] - 1], rule["quotes"], f"bollettino, {key}")
    listed = rules["segnalati"]
    bulletin = documents[listed["fonte"]]
    check_quotes(bulletin[listed["da"] - 1], listed["quotes"], "bollettino, emendamenti segnalati")
    rows = []
    for a in item["emendamenti"]:
        chosen = is_segnalato(bulletin, listed, a["id"])
        named = any(re.search(rf"(?<![\d.]){re.escape(a['id'])}(?!\d)", page) for page in documents[rules["voto"]["fonte"]])
        # The bulletin of the last sitting names an amendment only when it is discussed: this is how «no vote on record» is checked.
        if a["esito"] not in ("votato", "chiusura") or (a["esito"] == "votato") != named or (named and not chosen):
            raise ManovraError(f"emendamento {a['id']}: esito diverso dal bollettino")
        rows.append({"id": a["id"], "gruppo": a["gruppo"], "url": item["emendamentoUrl"].format(**a), "segnalato": chosen, "esito": a["esito"]})
    return {"segnalati": listed["da"]} | {k: rules[k]["pagina"] for k in ("parere", "voto", "chiusura")}, rows


def read_opzione_donna(item: dict[str, Any], commi: dict[str, dict[str, Any]], documents: dict[str, list[str]]) -> dict[str, Any]:
    """The act never names the scheme: its absence is checked on every paragraph, the vote on the Chamber's own record."""
    check_absent(commi, "Opzione donna")
    ordini, stenografico = documents["ordini"], documents["stenografico"]
    norma, order, vote = item["norma"], item["ordine"], item["voto"]
    commissione, emendamenti = read_commissione(item, documents)
    # The statute is read on Normattiva: the page has no fixed bytes to lock, so the phrases and the day are kept here.
    check_quotes(commi[item["comma"]]["text"], item["quotes"], f"comma {item['comma']}")
    check_quotes(ordini[order["pagina"] - 1], order["quotes"], f"ordine del giorno {order['numero']}")
    check_quotes(stenografico[vote["pagina"] - 1], vote["quotes"], f"votazione {vote['numero']}")
    return {
        "norma": {k: norma[k] for k in ("url", "testo", "osservata")},
        "comma": item["comma"], "pagina": commi[item["comma"]]["page"], "testo": item["testo"],
        "ordine": {k: order[k] for k in ("numero", "firma", "gruppo", "pagina")},
        "voto": read_voto(stenografico[vote["paginaElenco"] - 1], vote["numero"], order["numero"]) | {k: vote[k] for k in ("pagina", "paginaElenco")},
        "commissione": commissione, "emendamenti": emendamenti,
    }


def popolazione() -> dict[str, int]:
    """Residents by region from the municipal register already in the repository (ISTAT)."""
    data = json.loads((ROOT / "src/data/generated/istat-municipality-geography.json").read_text(encoding="utf-8"))
    columns = {name: i for i, name in enumerate(data["columns"])}
    out: dict[str, int] = {}
    for row in data["years"][-1]["rows"]:
        region = row[columns["regionCode"]]
        out[region] = out.get(region, 0) + row[columns["residentPopulation"]]
    if len(out) != 20:
        raise ManovraError("popolazione: le regioni non sono 20")
    return dict(sorted(out.items()))


def build(spec: dict[str, Any], documents: dict[str, list[str]]) -> dict[str, Any]:
    nota, governo, testo = documents["nota"], documents["governo"], documents["testo"]
    camera_missions, government_missions = parse_azioni(nota), parse_azioni(governo)
    before = {p["code"]: p["v"] for m in government_missions for p in m["programmi"]}
    before_mission = {m["code"]: m["v"] for m in government_missions}
    actions_before: dict[tuple[str, str, str], list[int]] = {}
    key = lambda p, a: (p["code"], a.get("ministero", ""), re.sub(r"[^a-z]", "", re.sub(r"[àèéìòù]'?|a'(?= |$)", "", a["label"].lower()))[:60])
    for mission in government_missions:
        for programme in mission["programmi"]:
            for action in programme["azioni"]:
                actions_before[key(programme, action)] = action["v"]
    for mission in camera_missions:
        mission["governo"] = before_mission[mission["code"]]
        for programme in mission["programmi"]:
            programme["governo"] = before.get(programme["code"], [0, 0, 0])
            for action in programme["azioni"]:
                action["governo"] = actions_before.get(key(programme, action), [0, 0, 0])
            if add([a["governo"] for a in programme["azioni"]]) != programme["governo"]:
                missing = [k for k in actions_before if k[0] == programme["code"] and k not in {key(programme, a) for a in programme["azioni"]}]
                programme["azioni"] += [{"label": "Azioni non più previste", "v": [0, 0, 0], "governo": add([actions_before[k] for k in missing])}]
                if add([a["governo"] for a in programme["azioni"]]) != programme["governo"]:
                    raise ManovraError(f"programma {programme['code']}: confronto con il testo del Governo incompleto")

    entrate, spese = parse_categorie(nota, "A/2"), parse_categorie(nota, "A/3")
    entrate_gov, spese_gov = parse_categorie(governo, "A/2"), parse_categorie(governo, "A/3")
    totals = {
        "camera": {"entrateFinali": check_titles(entrate, "TOTALE ENTRATE FINALI"), "speseFinali": check_titles(spese, "TOTALE SPESE FINALI"), "totale": add([m["v"] for m in camera_missions])},
        "governo": {"entrateFinali": check_titles(entrate_gov, "TOTALE ENTRATE FINALI"), "speseFinali": check_titles(spese_gov, "TOTALE SPESE FINALI"), "totale": add([m["v"] for m in government_missions])},
    }
    for side in totals.values():
        side["rimborsoDebito"] = [t - s for t, s in zip(side["totale"], side["speseFinali"])]
    for rows, old in ((entrate, entrate_gov), (spese, spese_gov)):
        if [r["label"] for r in rows] != [r["label"] for r in old]:
            raise ManovraError("categorie economiche diverse fra i due testi")
        for row, prior in zip(rows, old):
            row["governo"] = prior["v"]
    assign_rimborsi(camera_missions, parse_rimborsi(nota), totals["camera"]["rimborsoDebito"])
    if totals["governo"]["rimborsoDebito"] != totals["camera"]["rimborsoDebito"]:
        raise ManovraError("rimborso prestiti: totale diverso nel testo del Governo")
    debt = next(m for m in camera_missions if m["code"] == 34)
    repay = [a for p in debt["programmi"] for a in p["azioni"] if "rimborso" in a["label"].lower()]

    imposte = parse_imposte(nota)
    tributarie = next(r for r in entrate if r["titolo"] == "TITOLO I" and r["label"].startswith("TOTALE"))
    if add([r["camera"] for r in imposte]) != tributarie["v"] or add([r["governo"] for r in imposte]) != tributarie["governo"]:
        raise ManovraError("le imposte non danno il totale delle entrate tributarie")

    commi = commi_index(documents["articolato"])
    if len(commi) != spec["act"]["commi"]:
        raise ManovraError(f"testo: {len(commi)} commi letti")
    misure = []
    for measure in spec["misure"]:
        check_measure(measure, commi[measure["comma"]]["text"])
        misure.append({k: measure.get(k) for k in ("tema", "label", "comma", "anni", "quota", "entrata", "nota")} | {"pagina": commi[measure["comma"]]["page"], "quote": measure["quotes"][0]})
    curiosita = []
    for item in spec["curiosita"]:
        for number, quotes in item["fonti"].items():
            check_quotes(commi[number]["text"], quotes, f"comma {number}")
        first = next(iter(item["fonti"]))
        curiosita.append({k: item[k] for k in ("id", "titolo", "testo", "importo")} | {"comma": first, "commi": sorted(item["fonti"], key=int), "pagina": commi[first]["page"]})
    bonus = read_voci(spec["bonus"], commi, ("gruppo", "nome", "chi", "valore", "spesa", "nota"))
    nominati = read_voci(spec["nominati"], commi, ("nome", "scopo", "spesa"))
    fisco = read_fisco(spec["fisco"], commi, documents["dossier"])
    opzione_donna = read_opzione_donna(spec["opzioneDonna"], commi, documents)
    for number, fund in spec["fondi"].items():
        check_quotes(commi[number]["text"], [fund["quote"]], f"comma {number}")

    cited: dict[str, list[str]] = {number: [fund["quote"]] for number, fund in spec["fondi"].items()}
    for measure in spec["misure"]:
        cited.setdefault(measure["comma"], []).extend(measure["quotes"])
    for item in [*spec["curiosita"], *spec["bonus"], *spec["nominati"], *spec["fisco"]]:
        for number, quotes in item["fonti"].items():
            cited.setdefault(number, []).extend(quotes)
    check_legge(commi_index(documents["legge"]), len(commi), cited)

    with (ROOT / spec["transcription"]).open(encoding="utf-8", newline="") as handle:
        beneficiari = read_beneficiari(list(csv.DictReader(handle)), documents["ordini"])
    with (ROOT / spec["points"]).open(encoding="utf-8", newline="") as handle:
        punti = read_punti(list(csv.DictReader(handle)), beneficiari)
    known = {o["numero"] for o in spec["ordini"]}
    if {b["odg"] for b in beneficiari} != known:
        raise ManovraError("ordini del giorno: elenco e righe non coincidono")
    roster = json.loads((ROOT / spec["deputati"]["snapshot"]).read_text(encoding="utf-8"))
    schede = check_firmatari(spec["ordini"], roster, documents["ordini"])
    ordini = []
    for order in spec["ordini"]:
        rows = [b["cent"] for b in beneficiari if b["odg"] == order["numero"]]
        ordini.append({**order, "scheda": schede[order["numero"]], "righe": len(rows), "cent": [sum(r[i] or 0 for r in rows) for i in (0, 1)]})
    fondi = []
    for number, fund in spec["fondi"].items():
        assigned = [sum(o["cent"][i] for o in ordini if o["fondo"] == number) for i in (0, 1)]
        if any(a > f for a, f in zip(assigned, fund["cent"])):
            raise ManovraError(f"comma {number}: assegnato più della dotazione")
        fondi.append({"comma": number, "pagina": commi[number]["page"], "dotazioneCent": fund["cent"], "assegnatoCent": assigned})

    evidenza = []
    for item in spec["evidenza"]:
        rows = [b["id"] for b in beneficiari if b["nome"] == item["nome"] and item["contiene"].lower() in b["finalita"].lower()]
        if not rows:
            raise ManovraError(f"in evidenza: {item['nome']}, «{item['contiene']}» assente")
        evidenza.append({"gruppo": item["gruppo"], "righe": rows})

    dossier = documents["dossier"]
    note = spec["superbonusQuote"]
    check_quotes(dossier[note["page"] - 1], [note["quote"]], "dossier di sintesi")

    return {
        "schemaVersion": 1, "datasetId": "manovra-2027-2029", "version": spec["version"], "observedAt": spec["observedAt"],
        "act": spec["act"], "iter": spec["iter"], "totali": totals, "rimborsoAzioni": repay,
        "missioni": camera_missions, "categorieEntrate": entrate, "categorieSpese": spese, "imposte": imposte,
        "contoPa": {"anni": [2025, 2026, 2027, 2028, 2029], "mln": parse_conto_pa(documents["dpfp"])},
        "anno2026": compare_last_year(read_workbook(spec["artefacts"]["bilancio2026"]), camera_missions, spese, imposte),
        "misure": misure, "sanitaRegioni": parse_allegato4(testo), "curiosita": curiosita, "bonus": bonus, "nominati": nominati, "fisco": fisco, "opzioneDonna": opzione_donna, "evidenza": evidenza,
        "fondi": fondi, "ordini": ordini, "beneficiari": beneficiari, "punti": punti, "popolazione": popolazione(),
        "sources": [{"id": k, "label": a["label"], "url": a["url"], "sha256": a["sha256"]} for k, a in spec["artefacts"].items()]
        # The hash is the one of the official answer the versioned snapshot was built from.
        + [{"id": "deputati", "label": spec["deputati"]["label"], "url": spec["deputati"]["url"], "sha256": roster["source"]["responses"]["roster"]["sha256"]}],
    }


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--write", action="store_true")
    parser.add_argument("--code-sha")
    args = parser.parse_args()
    spec = json.loads(SPEC.read_text(encoding="utf-8"))
    payload = build(spec, read_documents(spec))
    data = (json.dumps(payload, ensure_ascii=False, separators=(",", ":")) + "\n").encode("utf-8")
    if args.write:
        if not re.fullmatch(r"[0-9a-f]{40}", args.code_sha or ""):
            raise SystemExit("--write richiede --code-sha con lo SHA completo del commit")
        OUTPUT.write_bytes(data)
        receipt = {
            "schemaVersion": 1, "documentPath": OUTPUT.relative_to(ROOT).as_posix(), "codeSha": args.code_sha,
            "sourceSha256": hashlib.sha256(data).hexdigest(), "sourceBytes": len(data), "version": payload["version"],
        }
        RECEIPT.write_text(json.dumps(receipt, indent=2) + "\n", encoding="utf-8")
    print(json.dumps({"bytes": len(data), "missioni": len(payload["missioni"]), "misure": len(payload["misure"]), "beneficiari": len(payload["beneficiari"]), "fondi": payload["fondi"]}, ensure_ascii=False))


if __name__ == "__main__":
    main()
