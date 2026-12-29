#!/usr/bin/env python3
"""The ten budget laws 2017-2026, comma by comma: what each one recalls of the previous ones.

Reads the Akoma Ntoso texts published by Normattiva, in the ORIGINAL version (the day of
publication, before any later change), locked by SHA-256 in the source spec.

Two things in the source would silently break the counts, so both are checked:
- in two laws a run of commi is not marked and sits inside the text of the previous comma
  (816-900 of law 207/2024, 129-200 of law 199/2025). They are split by their own number and
  every article must then be numbered 1..N without holes;
- Normattiva marks the references by hand. The count joins the marked links with a reading of
  the text, and the two must agree within the tolerance of the spec.

    python3 scripts/etl/leggi_di_bilancio.py --fetch   # downloads what is missing in .cache
    python3 scripts/etl/leggi_di_bilancio.py --write   # writes the snapshot
    python3 scripts/etl/leggi_di_bilancio.py --check   # compares it with the committed one
"""

from __future__ import annotations

import argparse
import hashlib
import json
import re
import subprocess
import tempfile
import xml.etree.ElementTree as ET
from collections import defaultdict
from pathlib import Path
from statistics import median
from typing import Any, Iterator

ROOT = Path(__file__).resolve().parents[2]
SPEC = ROOT / "scripts/etl/specs/leggi-di-bilancio.source.json"
OUTPUT = ROOT / "src/data/generated/leggi-di-bilancio.json"
CACHE = ROOT / ".cache/leggi-di-bilancio"
AKN = "{http://docs.oasis-open.org/legaldocml/ns/akn/3.0}"
OPEN, CLOSE = "\u27e6", "\u27e7"  # link markers added to the text, never present in the laws

SUFFIX = "bis|ter|quater|quinquies|sexies|septies|octies|novies|decies|undecies|duodecies|terdecies|quaterdecies"
NUM = rf"\d+(?:-(?:{SUFFIX}))?"
ITEM = rf"(?:da {NUM} a {NUM}|{NUM})"
LIST = rf"{ITEM}(?:(?:, | e |, e | nonche' ){ITEM})*"
MENTION = re.compile(r"(?:\d+°? \w+ (?P<y1>\d{4}),? ?n\. ?(?P<n1>\d+)|n\. ?(?P<n2>\d+) del (?P<y2>\d{4}))\b")
LAW = r"(?:della|dalla|alla|nella) (?:citata |medesima |predetta |stessa |richiamata |suddetta )?legge " + MENTION.pattern
ORDINAL = "(?:primo|secondo|terzo|quarto|quinto|sesto|settimo|ottavo|nono|decimo|penultimo|ultimo)"
LETTER = rf"[a-z]{{1,2}}(?:-(?:{SUFFIX}))? ?\)"
PIECE = rf"(?:alinea|letter[ae] (?:da )?{LETTER}(?:(?:, | e |, e | a ){LETTER})*|numer[io] \d+\)?(?:(?:, | e |, e ){NUM}\)?)*|(?:al |del )?{ORDINAL}(?:(?:, | e |, e | al ){ORDINAL})* period[io])"
# «, lettera c), secondo periodo,»: what may stand between a comma and its law. Anything else is another provision.
DETAIL = rf"(?:,? {PIECE}){{0,3}}"
TARGETS = (
    re.compile(rf"articolo (?P<art>{NUM}), comm[ai] (?P<commi>{LIST}){DETAIL},? {LAW}"),
    re.compile(rf"comm[ai] (?P<commi>{LIST}){DETAIL},? dell'articolo (?P<art>{NUM}),? {LAW}"),
)
# «All'articolo 1 della legge X, sono apportate le seguenti modificazioni: a) al comma 366 ...; b) il comma 368 ...»:
# the commi come after the law, up to the first word that opens another act or article.
AMENDED = re.compile(rf"articolo (?P<art>{NUM}) {LAW}")
OTHER_ACT = re.compile(r"\b(?:articol[oi]|legge|decreto|testo unico|regolamento|presente|codice)\b")
COMMI = re.compile(rf"\bcomm[ai] ({LIST})")
LINK = re.compile(rf"{OPEN}/akn/it/act/legge/stato/(\d{{4}})-\d\d-\d\d/(\d+)/!main(?:#art_(\d+)([a-z]*)(?:-com(\d+)([a-z]*))?)?")
LINKS = re.compile(rf"{OPEN}[^{CLOSE}]*{CLOSE}")

IS = r"\b(?:e'|sono)(?: (?!stat[aeio]\b)\w+'?){0,2}? "
MONEY = re.compile(r"\beuro\b")
# What the sentence that holds the reference does. More than one can apply.
ACTIONS = {
    "modifica": re.compile(rf"apportate le seguenti modific|{IS}(?:sostituit|inserit|aggiunt|premess|modificat|soppress)[aeio]\b", re.I),
    "abroga": re.compile(rf"{IS}abrogat[aeio]\b", re.I),
    "aumenta": re.compile(rf"(?<!come ){IS}(?:rifinanziat|incrementat)[aeio]\b|{IS}assegnat[aeio] ulteriori\b", re.I),
    "riduce": re.compile(rf"{IS}ridott[aeio]\b|(?:corrispondente|mediante) riduzione", re.I),
    "proroga": re.compile(rf"{IS}(?:prorogat|differit)[aeio]\b|\bproroga (?:di|del|dell'|della)\b", re.I),
    "deroga": re.compile(r"\bin deroga\b", re.I),
}
NEEDS_MONEY = {"aumenta", "riduce"}
# «in deroga» counts only when the law is what the comma derogates from: named after it, with no other verb in between.
OTHER_VERB = re.compile(r"\b(?:e'|sono|puo'|possono|mediante|nel rispetto|nell'ambito|nei limiti|limitatamente|per cento)(?!\w)")


class BudgetLawError(Exception):
    """A text does not match its lock, or its commi do not add up."""


# ── Reading a law ─────────────────────────────────────────────────────────


def marked(element: ET.Element) -> str:
    """The text of an element, with every link target written before its words."""
    parts: list[str] = []

    def walk(node: ET.Element) -> None:
        if node.tag == AKN + "ref":
            parts.append(f"{OPEN}{node.get('href', '')}{CLOSE}")
        parts.append(node.text or "")
        for child in node:
            walk(child)
            parts.append(child.tail or "")

    walk(element)
    return re.sub(r"\s+", " ", "".join(parts)).strip()


def plain(text: str) -> str:
    return LINKS.sub("", text)


def split_swallowed(text: str, first: int, following: int | None) -> list[tuple[int, str]]:
    """Commi `first`..`following - 1` found in one marked paragraph, cut at their own number."""
    cuts, position = [0], 0
    for number in range(first + 1, following or first + 1):
        position = text.find(f" {number}. ", position)
        if position < 0:
            raise BudgetLawError(f"comma {number}: assente anche nel testo del comma {first}")
        cuts.append(position)
        position += 1
    cuts.append(len(text))
    return [(first + i, text[cuts[i]:cuts[i + 1]].strip()) for i in range(len(cuts) - 1)]


def read_law(root: ET.Element) -> list[tuple[int, int, str]]:
    """(article, comma, marked text) for the whole body, numbered 1..N in every article."""
    body = root.find(f".//{AKN}body")
    if body is None:
        raise BudgetLawError("testo senza articolato")
    rows: list[tuple[int, int, str]] = []
    for article in body.iter(AKN + "article"):
        number = re.match(r"Art\. (\d+)\.?$", (article.findtext(AKN + "num") or "").strip())
        if not number:
            raise BudgetLawError(f"articolo senza numero: {article.findtext(AKN + 'num')!r}")
        art = int(number[1])
        paragraphs = []
        for paragraph in article.findall(AKN + "paragraph"):
            label = re.match(r"(\d+)\.?$", (paragraph.findtext(AKN + "num") or "").strip())
            paragraphs.append((int(label[1]) if label else None, marked(paragraph)))
        numbered = [(n, text) for n, text in paragraphs if n is not None]
        if not numbered:
            # A one-comma article is published without a number; more than one would be ambiguous.
            if len(paragraphs) != 1:
                raise BudgetLawError(f"articolo {art}: {len(paragraphs)} commi senza numero")
            numbered = [(1, paragraphs[0][1])]
        elif paragraphs[0][0] is None:
            paragraphs = paragraphs[1:]  # the heading of the article, marked as a paragraph
        if len(numbered) > 1 and len(paragraphs) != len(numbered):
            raise BudgetLawError(f"articolo {art}: testo senza numero tra i commi")
        commi = []
        for i, (n, text) in enumerate(numbered):
            commi += split_swallowed(text, n, numbered[i + 1][0] if i + 1 < len(numbered) else None)
        if [n for n, _ in commi] != list(range(1, len(commi) + 1)):
            raise BudgetLawError(f"articolo {art}: numerazione dei commi con salti")
        rows += [(art, n, text) for n, text in commi]
    return rows


# ── References ────────────────────────────────────────────────────────────


def expand(text: str) -> list[str]:
    """«da 44 a 46 e 50» -> 44, 45, 46, 50."""
    numbers = []
    for start, end, one in re.findall(rf"da ({NUM}) a ({NUM})|({NUM})", text):
        if one:
            numbers.append(one)
            continue
        a, b = int(start.split("-")[0]), int(end.split("-")[0])
        if b < a:
            raise BudgetLawError(f"intervallo di commi rovesciato: {text!r}")
        numbers += list(dict.fromkeys([start, *(str(n) for n in range(a + 1, b)), end]))
    return numbers


def key(match: re.Match[str]) -> str:
    return f"{match['n1'] or match['n2']}/{match['y1'] or match['y2']}"


def suffixed(number: str, letters: str) -> str:
    return f"{number}-{letters}" if letters else number


def quoted(text: str) -> list[bool]:
    """For every character, whether it stands inside «...»: words written into another act."""
    depth, flags = 0, []
    for char in text:
        depth += char == "«"
        flags.append(depth > 0)
        depth -= char == "»" and depth > 0
    return flags


def sentence(text: str, inside: list[bool], start: int, end: int) -> tuple[str, str]:
    """The unquoted words of the sentence before and after a reference; quoted ones become blanks."""
    left = max((m.end() for m in re.finditer(r";|\. (?=[A-Z])", text[:start]) if not inside[m.start()]), default=0)
    right = next((end + m.start() for m in re.finditer(r";|\.(?= [A-Z]|$)", text[end:]) if not inside[end + m.start()]), len(text))
    unquoted = "".join(" " if inside[left + i] else char for i, char in enumerate(text[left:right]))
    return unquoted[:start - left], unquoted[start - left:]


def actions(before: str, after: str) -> set[str]:
    body = before + after
    names = {name for name, pattern in ACTIONS.items() if pattern.search(body) and (name not in NEEDS_MONEY or MONEY.search(body))}
    waiver = before.lower().rfind("in deroga")
    if "deroga" in names and (waiver < 0 or OTHER_VERB.search(before[waiver:])):
        names.discard("deroga")
    return names


def references(text: str, budgets: dict[str, int]) -> dict[int, dict[str, Any]]:
    """Budget year -> how this comma recalls that budget law."""
    words = plain(text)
    inside = quoted(words)
    found: dict[int, dict[str, Any]] = {}

    def entry(year: int) -> dict[str, Any]:
        return found.setdefault(year, {"link": False, "testo": False, "bersagli": set(), "azioni": set(), "virgolette": True})

    for match in LINK.finditer(text):
        year = budgets.get(f"{match[2]}/{match[1]}")
        if year:
            entry(year)["link"] = True
            if match[5]:
                entry(year)["bersagli"].add((suffixed(match[3], match[4]), suffixed(match[5], match[6])))
    for match in MENTION.finditer(words):
        year = budgets.get(key(match))
        # «n. 208 del 2015» is a budget law only when the words before say «legge».
        if not year or not re.search(r"\blegg[ei]\b[^;]{0,80}$", words[:match.start()]):
            continue
        item = entry(year)
        item["testo"] = True
        if inside[match.start()]:
            continue
        item["virgolette"] = False
        before, after = sentence(words, inside, match.start(), match.end())
        item["azioni"] |= actions(before, after)
    for pattern in TARGETS:
        for match in pattern.finditer(words):
            year = budgets.get(key(match))
            if year:
                entry(year)["bersagli"].update((match["art"], comma) for comma in expand(match["commi"]))
    unquoted = "".join(" " if inside[i] else char for i, char in enumerate(words))
    for match in AMENDED.finditer(unquoted):
        year = budgets.get(key(match))
        if year:
            following = OTHER_ACT.split(unquoted[match.end():], maxsplit=1)[0]
            for commi in COMMI.finditer(following):
                entry(year)["bersagli"].update((match["art"], comma) for comma in expand(commi[1]))
    return found


# ── Snapshot ──────────────────────────────────────────────────────────────


def count_words(text: str) -> int:
    return len(re.findall(r"[^\W\d_]+(?:'[^\W\d_]+)?|\d[\d.,]*", plain(text)))


def comma_order(comma: str) -> tuple[int, int]:
    number, _, suffix = comma.partition("-")
    return int(number), 1 + SUFFIX.split("|").index(suffix) if suffix else 0


def load(entry: dict[str, Any]) -> ET.Element:
    content = (CACHE / f"{entry['codice']}.xml").read_bytes()
    if hashlib.sha256(content).hexdigest() != entry["sha256"]:
        raise BudgetLawError(f"{entry['codice']}: SHA-256 diverso dal source lock")
    return ET.fromstring(content)


def build(spec: dict[str, Any], roots: Iterator[tuple[dict[str, Any], ET.Element]]) -> dict[str, Any]:
    budgets = {row["legge"]: row["anno"] for row in [*spec["precedenti"], *spec["leggi"]]}
    laws, recalls = [], []
    only_link = only_text = 0
    for entry, root in roots:
        year = entry["anno"]
        rows = read_law(root)
        if len(rows) != entry["commi"]:
            raise BudgetLawError(f"legge {entry['legge']}: {len(rows)} commi, attesi {entry['commi']}")
        words = {(art, comma): count_words(text) for art, comma, text in rows}
        first = [n for (art, _), n in words.items() if art == 1]
        for art, comma, text in rows:
            for target, item in sorted(references(text, budgets).items()):
                if target == year:
                    continue
                if target > year:
                    raise BudgetLawError(f"legge {entry['legge']}, comma {comma}: richiama una legge successiva")
                only_link += item["link"] and not item["testo"]
                only_text += item["testo"] and not item["link"]
                recalls.append({
                    "da": year, "art": art, "comma": comma, "verso": target,
                    "azioni": [name for name in ACTIONS if name in item["azioni"]],
                    "bersagli": [list(t) for t in sorted(item["bersagli"], key=lambda t: (comma_order(t[0]), comma_order(t[1])))],
                    **({"virgolette": True} if item["virgolette"] and item["testo"] else {}),
                })
        laws.append({
            "anno": year, "legge": entry["legge"], "data": entry["data"], "gazzetta": entry["gazzetta"], "codice": entry["codice"],
            "articoli": len({art for art, _ in words}), "commi": len(words), "commiArt1": len(first),
            "parole": sum(words.values()), "paroleArt1": sum(first), "medianaArt1": round(median(first)),
            "commaPiuLungo": max(((n, comma) for (art, comma), n in words.items() if art == 1))[::-1],
        })
    if only_link + only_text > spec["tolleranza"]:
        raise BudgetLawError(f"link e testo discordano in {only_link + only_text} casi, tolleranza {spec['tolleranza']}")
    return {
        "schemaVersion": 1,
        "version": spec["version"],
        "controllato": spec["controllato"],
        "precedenti": spec["precedenti"],
        "leggi": laws,
        "richiami": recalls,
        "riscontro": {"soloLink": only_link, "soloTesto": only_text},
        "bersagli": ranking(recalls),
    }


def ranking(recalls: list[dict[str, Any]], least: int = 6) -> list[dict[str, Any]]:
    """Commi recalled by at least `least` of the ten laws."""
    by: dict[tuple[int, str, str], dict[int, int]] = defaultdict(lambda: defaultdict(int))
    measures = set()  # recalled at least once by article 1, not only by the yearly accounting articles
    for row in recalls:
        for art, comma in row["bersagli"]:
            by[row["verso"], art, comma][row["da"]] += 1
            if row["art"] == 1:
                measures.add((row["verso"], art, comma))
    rows = [{"anno": y, "art": a, "comma": c, "leggi": len(v), "commi": sum(v.values()), "perAnno": dict(sorted(v.items())), "misura": (y, a, c) in measures} for (y, a, c), v in by.items() if len(v) >= least]
    return sorted(rows, key=lambda r: (-r["leggi"], -r["commi"], r["anno"], comma_order(r["art"]), comma_order(r["comma"])))


def render(payload: dict[str, Any]) -> str:
    """One row per line, so that a new law is a readable diff."""
    parts = []
    for name, value in payload.items():
        if isinstance(value, list):
            body = ",\n    ".join(json.dumps(row, ensure_ascii=False, separators=(",", ":")) for row in value)
            parts.append(f'  "{name}": [\n    {body}\n  ]')
        else:
            parts.append(f'  "{name}": {json.dumps(value, ensure_ascii=False)}')
    return "{\n" + ",\n".join(parts) + "\n}\n"


def fetch(entry: dict[str, Any]) -> None:
    """The AKN export answers only to a session that has opened the page of the act."""
    target = CACHE / f"{entry['codice']}.xml"
    if target.exists():
        return
    CACHE.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile() as jar:
        for url, output in ((entry["pagina"], "/dev/null"), (entry["url"], str(target))):
            subprocess.run(["curl", "-fsSL", "-m", "180", "-A", "Mozilla/5.0", "-c", jar.name, "-b", jar.name, "-o", output, url], check=True)
    if hashlib.sha256(target.read_bytes()).hexdigest() != entry["sha256"]:
        target.rename(target.with_suffix(".rejected"))
        raise BudgetLawError(f"{entry['codice']}: il testo scaricato non è quello del source lock")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    for flag in ("--fetch", "--write", "--check"):
        parser.add_argument(flag, action="store_true")
    args = parser.parse_args()
    spec = json.loads(SPEC.read_text(encoding="utf-8"))
    if args.fetch:
        for entry in spec["leggi"]:
            fetch(entry)
    if not (args.write or args.check):
        return
    text = render(build(spec, ((entry, load(entry)) for entry in spec["leggi"])))
    if args.write:
        OUTPUT.write_text(text, encoding="utf-8")
    elif OUTPUT.read_text(encoding="utf-8") != text:
        raise SystemExit("leggi-di-bilancio.json non corrisponde ai testi bloccati: rigenerare con --write")


if __name__ == "__main__":
    main()
