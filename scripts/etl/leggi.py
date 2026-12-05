"""Le leggi alla prova dei numeri (issue #945): verifica ogni cifra prima di pubblicarla.

Per ogni misura lo spec elenca documenti ufficiali bloccati da SHA-256 e byte, e i
fatti estratti: ogni fatto porta la frase esatta del documento e il numero come vi
compare scritto. Il build fallisce se la frase non e' nel documento (alla pagina
indicata), se il numero scritto non e' il valore salvato o se la fonte non e' un
host istituzionale https. Gli indicatori derivati (rapporto, differenza) usano solo
fatti esistenti, con unita' coerenti e un'avvertenza esplicita. Nessun punteggio
sintetico: il payload espone i fatti separati, con fonte, periodo e perimetro.
"""

from __future__ import annotations

import argparse
import hashlib
import html
import io
import json
import math
import re
import sys
import unicodedata
from pathlib import Path
from typing import Any
from urllib.parse import urlparse

ROOT = Path(__file__).resolve().parents[2]
DEFAULT_SPEC = ROOT / "scripts/etl/specs/leggi.source.json"
DEFAULT_OUTPUT = ROOT / "src/data/generated/leggi.json"
DEFAULT_RECEIPT = ROOT / "src/data/generated/leggi.receipt.json"

KINDS = ("costo-previsto", "costo-aggiornato", "costo-osservato", "platea", "distribuzione", "valutazione", "stato", "voto")
STATUSES = ("in-vigore", "modificata", "in-esaurimento", "scaduta", "abrogata", "sostituita")
# Istituzioni pubbliche italiane ed europee: ogni host deve terminare con uno di questi domini.
OFFICIAL_DOMAINS = (
    "gov.it", "normattiva.it", "gazzettaufficiale.it", "camera.it", "senato.it", "parlamento.it", "upbilancio.it",
    "istat.it", "bancaditalia.it", "inps.it", "corteconti.it", "enea.it", "cnel.it", "europa.eu", "oecd.org",
    "agenziaentrate.it", "inapp.it", "openbdap.rgs.mef.gov.it",
)
SCALE = {"miliardi": 1e9, "miliardo": 1e9, "mld": 1e9, "milioni": 1e6, "milione": 1e6, "mln": 1e6, "mila": 1e3, "migliaia": 1e3}
DECREASE = re.compile(r"\b(decrement\w*|riduzion\w*|ridu\w*|cal[oi]|contrazion\w*|diminu\w*|perd\w*|minor\w*|in meno|taglio)\b")
NUMBER = re.compile(r"[-−]?\d{1,3}(?:\.\d{3})+(?:,\d+)?|[-−]?\d+(?:,\d+)?")


class LeggiError(Exception):
    pass


def sha256(payload: bytes) -> str:
    return hashlib.sha256(payload).hexdigest()


def plain(text: str) -> str:
    text = unicodedata.normalize("NFKC", text).replace("’", "'").replace("−", "-")
    return re.sub(r"\s+", " ", text).strip()


def compact(text: str) -> str:
    return re.sub(r"\s+", "", plain(text))


def written(text: str) -> tuple[float, float]:
    """Il primo numero scritto in italiano nel testo e la scala che lo segue (1 se assente)."""
    flat = re.sub(r"(\d),\s+(\d)", r"\1,\2", plain(text))
    match = NUMBER.search(flat)
    if not match:
        raise LeggiError(f"nessun numero in {text!r}")
    value = float(match.group(0).replace("−", "-").replace(".", "").replace(",", "."))
    word = re.match(r"[a-z]+", flat[match.end():].lstrip().lower())
    return value, SCALE.get(word.group(0), 1.0) if word else 1.0


def text_value(text: str) -> float:
    number, scale = written(text)
    return number * scale


def unit_scale(unit: str | None) -> tuple[float, str | None]:
    """«milioni di euro» -> (1e6, «euro»): il valore salvato e' espresso nella scala dell'unita'."""
    if not unit:
        return 1.0, unit
    match = re.match(r"(miliardi|miliardo|milioni|milione|migliaia|mila|mld|mln)\s+(?:di\s+)?(.+)", unit.strip())
    return (SCALE[match.group(1)], match.group(2)) if match else (1.0, unit)


def official(url: str) -> bool:
    parsed = urlparse(url or "")
    host = (parsed.hostname or "").lower()
    return parsed.scheme == "https" and any(host == d or host.endswith("." + d) for d in OFFICIAL_DOMAINS)


class Documents:
    """Testo dei documenti bloccati, letto una volta e verificato contro SHA-256 e byte."""

    def __init__(self, artefacts: dict[str, Any], root: Path, label: str):
        self.artefacts, self.root, self.label = artefacts, root, label
        self.cache: dict[tuple[str, Any], str] = {}

    def raw(self, key: str) -> bytes:
        if key not in self.artefacts:
            raise LeggiError(f"{self.label}: documento {key} non dichiarato")
        entry = self.artefacts[key]
        payload = (self.root / entry["path"]).read_bytes()
        if len(payload) != entry["bytes"]:
            raise LeggiError(f"{self.label}/{key}: {len(payload)} byte invece di {entry['bytes']}")
        if sha256(payload) != entry["sha256"]:
            raise LeggiError(f"{self.label}/{key}: SHA-256 diverso dal source lock")
        return payload

    def text(self, key: str, page: int | None) -> str:
        cache_key = (key, page)
        if cache_key in self.cache:
            return self.cache[cache_key]
        payload = self.raw(key)
        path = self.artefacts[key]["path"].lower()
        if path.endswith(".pdf"):
            from pypdf import PdfReader

            reader = PdfReader(io.BytesIO(payload))
            pages = [page] if page else range(1, len(reader.pages) + 1)
            if page and not 1 <= page <= len(reader.pages):
                raise LeggiError(f"{self.label}/{key}: pagina {page} assente")
            body = "\n".join(reader.pages[p - 1].extract_text() or "" for p in pages)
        elif path.endswith(".xlsx"):
            body = ""
        else:
            body = payload.decode("utf-8", errors="replace")
            if path.endswith((".html", ".htm")) or body.lstrip().lower().startswith(("<!doctype", "<html")):
                body = re.sub(r"(?is)<(script|style)\b.*?</\1>", " ", body)
                body = html.unescape(re.sub(r"<[^>]+>", " ", body))
        self.cache[cache_key] = compact(body)
        return self.cache[cache_key]

    def cell(self, key: str, ref: str) -> Any:
        from openpyxl import load_workbook

        sheet, _, address = ref.rpartition("!")
        book = load_workbook(io.BytesIO(self.raw(key)), read_only=True, data_only=True)
        return book[sheet.strip("'")][address].value if sheet else book.active[address].value


def check_artefact(label: str, key: str, entry: dict[str, Any]) -> dict[str, Any]:
    for field in ("path", "url", "sha256", "bytes", "owner", "title"):
        if entry.get(field) in (None, ""):
            raise LeggiError(f"{label}/{key}: campo {field} mancante")
    if not official(entry["url"]):
        raise LeggiError(f"{label}/{key}: {entry['url']} non e' una fonte ufficiale https")
    if not re.fullmatch(r"[0-9a-f]{64}", entry["sha256"]):
        raise LeggiError(f"{label}/{key}: SHA-256 non valido")
    return {k: entry.get(k) for k in ("url", "owner", "title", "date", "license", "sha256")}


def check_fact(label: str, fact: dict[str, Any], docs: Documents, sources: dict[str, Any]) -> dict[str, Any]:
    fid = fact.get("id") or "?"
    where = f"{label}/{fid}"
    if fact.get("kind") not in KINDS:
        raise LeggiError(f"{where}: tipo {fact.get('kind')!r} non ammesso")
    for field in ("label", "period", "valueText", "phrase", "artefact"):
        if not fact.get(field):
            raise LeggiError(f"{where}: campo {field} mancante")
    if fact.get("value") is not None and not fact.get("unit"):
        raise LeggiError(f"{where}: campo unit mancante")
    if fact["artefact"] not in sources:
        raise LeggiError(f"{where}: documento {fact['artefact']} non dichiarato")
    value = fact.get("value")
    cell = fact.get("cell")
    if cell:
        # A spreadsheet cell has no sentence: the proof is the cell value itself, read from the locked workbook.
        if value is None:
            raise LeggiError(f"{where}: una cella deve avere un valore")
        found = docs.cell(fact["artefact"], cell)
        if isinstance(found, bool) or not isinstance(found, (int, float)) or not math.isclose(float(found), float(value), rel_tol=1e-9, abs_tol=1e-6):
            raise LeggiError(f"{where}: cella {cell} vale {found!r}, non {value}")
    elif compact(fact["valueText"]) not in compact(fact["phrase"]):
        raise LeggiError(f"{where}: il valore scritto non compare nella frase citata")
    if value is not None and not cell:
        if not isinstance(value, (int, float)) or isinstance(value, bool) or not math.isfinite(value):
            raise LeggiError(f"{where}: valore non numerico")
        number, scale = written(fact["valueText"])
        factor, _ = unit_scale(fact["unit"])
        # The scale is written next to the number ("5,8 miliardi") or stated by the unit of a table ("5.894" in milioni).
        target = value
        if value < 0 < number:
            # "un decremento di 1.300 euro": the sign is in the words, and only a word of decrease may supply it.
            if not DECREASE.search(plain(fact["phrase"]).lower()):
                raise LeggiError(f"{where}: valore negativo ma la frase non descrive un calo")
            target = -value
        same = math.isclose(number * scale, target * factor, rel_tol=1e-9, abs_tol=1e-9) or (
            scale == 1 and math.isclose(number, target, rel_tol=1e-9, abs_tol=1e-9))
        if not same:
            raise LeggiError(f"{where}: valore {value} {fact['unit']} diverso dal numero scritto {fact['valueText']!r}")
    raw_page = fact.get("page")
    page = raw_page if isinstance(raw_page, int) and not isinstance(raw_page, bool) else None
    locator = raw_page if isinstance(raw_page, str) and raw_page.strip() else None
    if cell:
        pass
    elif compact(fact["phrase"]) not in docs.text(fact["artefact"], page):
        raise LeggiError(f"{where}: frase non trovata nel documento {fact['artefact']}")
    return {
        "id": fid, "kind": fact["kind"], "label": fact["label"], "period": fact["period"], "value": value,
        "unit": fact["unit"], "valueText": fact["valueText"], "quote": None if cell else fact["phrase"], "page": page, "locator": locator,
        "cell": cell, "perimeter": fact.get("perimeter"), "note": fact.get("note"), "source": sources[fact["artefact"]],
    }


def indicator(label: str, spec: dict[str, Any], facts: dict[str, dict[str, Any]]) -> dict[str, Any]:
    iid = spec.get("id") or "?"
    where = f"{label}/{iid}"
    for field in ("label", "unit"):
        if not spec.get(field):
            raise LeggiError(f"{where}: campo {field} mancante")
    if not spec.get("caveat"):
        raise LeggiError(f"{where}: ogni indicatore deve dichiarare un'avvertenza")
    op = spec.get("op")
    names = {"ratio": ("numerator", "denominator"), "difference": ("minuend", "subtrahend")}.get(op)
    if not names:
        raise LeggiError(f"{where}: operazione {op!r} non ammessa")
    inputs = [spec.get(n) for n in names]
    for ref in inputs:
        if ref not in facts:
            raise LeggiError(f"{where}: fatto {ref} inesistente")
        if facts[ref]["value"] is None:
            raise LeggiError(f"{where}: fatto {ref} senza valore")
    (fa, ua), (fb, ub) = (unit_scale(facts[r]["unit"]) for r in inputs)
    a, b = facts[inputs[0]]["value"] * fa, facts[inputs[1]]["value"] * fb
    if op == "ratio":
        if b == 0:
            raise LeggiError(f"{where}: denominatore {inputs[1]} pari a zero")
        value = a / b
    else:
        if ua != ub:
            raise LeggiError(f"{where}: unità diverse ({ua} e {ub})")
        value = a - b
    return {"id": iid, "op": op, "label": spec["label"], "unit": spec["unit"], "value": value, "inputs": inputs,
            "caveat": spec["caveat"], "note": spec.get("note")}


ROLE_KINDS = {"previsto": ("costo-previsto", "costo-aggiornato"), "osservato": ("costo-osservato",)}


def role_of(fact: dict[str, Any]) -> str:
    """A bar is drawn as a forecast or as an observed figure according to the kind of its fact, never by choice."""
    return "previsto" if fact["kind"] in ROLE_KINDS["previsto"] else "osservato"


def chart(label: str, spec: dict[str, Any], facts: dict[str, dict[str, Any]]) -> dict[str, Any]:
    """A chart draws verified facts of its own measure on one base unit; it never computes new figures."""
    cid = spec.get("id") or "?"
    where = f"{label}/grafico {cid}"
    if not spec.get("title"):
        raise LeggiError(f"{where}: titolo mancante")
    if not spec.get("caveat"):
        raise LeggiError(f"{where}: ogni grafico deve dichiarare un'avvertenza")
    units: set[str | None] = set()

    def point(ref: str | None) -> tuple[float, dict[str, Any]]:
        if ref not in facts:
            raise LeggiError(f"{where}: fatto {ref} inesistente")
        f = facts[ref]
        if f["value"] is None:
            raise LeggiError(f"{where}: fatto {ref} senza valore")
        factor, base = unit_scale(f["unit"])
        units.add(base)
        if len(units) > 1:
            raise LeggiError(f"{where}: unità diverse nello stesso grafico ({sorted(map(str, units))})")
        return f["value"] * factor, f

    out: dict[str, Any] = {"id": cid, "type": spec.get("type"), "title": spec["title"], "caveat": spec["caveat"], "note": spec.get("note")}
    if spec.get("type") == "years":
        series = []
        for s in spec.get("series") or []:
            role = s.get("role")
            if role not in ROLE_KINDS or not s.get("name"):
                raise LeggiError(f"{where}: serie senza nome o con ruolo {role!r}")
            points, years = [], set()
            for p in s.get("points") or []:
                year = p.get("year")
                if not isinstance(year, int) or not 1990 <= year <= 2100 or year in years:
                    raise LeggiError(f"{where}: anno {year} non valido o ripetuto nella serie {s['name']}")
                years.add(year)
                value, f = point(p.get("fact"))
                if f["kind"] not in ROLE_KINDS[role]:
                    raise LeggiError(f"{where}: {f['id']} ({f['kind']}) non può stare nella serie {role}")
                points.append({"year": year, "value": value, "fact": f["id"]})
            if not points:
                raise LeggiError(f"{where}: serie {s['name']} vuota")
            series.append({"name": s["name"], "role": role, "points": sorted(points, key=lambda x: x["year"])})
        if not series or sum(len(s["points"]) for s in series) < 2:
            raise LeggiError(f"{where}: servono almeno due punti")
        out["series"] = series
    elif spec.get("type") == "bars":
        bars = []
        for b in spec.get("bars") or []:
            if not b.get("label"):
                raise LeggiError(f"{where}: barra senza etichetta")
            value, f = point(b.get("fact"))
            bars.append({"label": b["label"], "value": value, "fact": f["id"], "role": role_of(f)})
        if len(bars) < 2:
            raise LeggiError(f"{where}: servono almeno due barre")
        total = None
        if spec.get("total"):
            value, f = point(spec["total"].get("fact"))
            # Components shown as the parts of a total must add up to it, within the rounding of the source (0,05 units).
            factor = unit_scale(f["unit"])[0]
            if abs(sum(b["value"] for b in bars) - value) > 0.05 * factor + 1e-6:
                raise LeggiError(f"{where}: le componenti non tornano col totale {f['id']}")
            total = {"label": spec["total"].get("label") or f["label"], "value": value, "fact": f["id"], "role": role_of(f)}
        out["bars"], out["total"] = bars, total
    else:
        raise LeggiError(f"{where}: tipo {spec.get('type')!r} non ammesso")
    out["unit"] = units.pop()
    return out


def check_summary(label: str, summary: str | None, facts: list[dict[str, Any]]) -> None:
    """The prose may only repeat numbers that a verified fact of the same measure carries (years excepted)."""
    if not summary:
        return
    known: set[float] = set()
    for f in facts:
        if f["value"] is not None:
            known.add(round(abs(f["value"]), 6))
        for text in (f["valueText"], f["quote"] or ""):
            flat = re.sub(r"(\d),\s+(\d)", r"\1,\2", plain(text))
            for m in NUMBER.finditer(flat):
                known.add(round(abs(float(m.group(0).replace("−", "-").replace(".", "").replace(",", "."))), 6))
    for m in NUMBER.finditer(plain(summary)):
        token = m.group(0)
        number = abs(float(token.replace("−", "-").replace(".", "").replace(",", ".")))
        if re.fullmatch(r"(19|20)\d\d", token):
            continue
        if round(number, 6) not in known:
            raise LeggiError(f"{label}: il numero {token} della sintesi non corrisponde a nessun fatto verificato")


def measure(spec: dict[str, Any], root: Path) -> dict[str, Any]:
    label = spec.get("id") or "?"
    if not re.fullmatch(r"[a-z0-9-]+", label):
        raise LeggiError(f"{label}: id non valido")
    law = spec.get("law") or {}
    if law.get("status") not in STATUSES:
        raise LeggiError(f"{label}: stato normativo {law.get('status')!r} non ammesso")
    for field in ("act", "statusAsOf", "statusNote"):
        if not law.get(field):
            raise LeggiError(f"{label}: campo law.{field} mancante")
    if law.get("normattivaUrl") and not official(law["normattivaUrl"]):
        raise LeggiError(f"{label}: link normativo non ufficiale")
    sources = {k: check_artefact(label, k, v) for k, v in spec["artefacts"].items()}
    docs = Documents(spec["artefacts"], root, label)
    facts: dict[str, dict[str, Any]] = {}
    for raw in spec["facts"]:
        built = check_fact(label, raw, docs, sources)
        if built["id"] in facts:
            raise LeggiError(f"{label}: id {built['id']} duplicato")
        facts[built["id"]] = built
    for key in spec["artefacts"]:
        docs.raw(key)  # anche i documenti senza fatti devono corrispondere al lock
    check_summary(label, spec.get("summary"), list(facts.values()))
    for gap in spec.get("gaps", []):
        check_summary(label, gap, list(facts.values()))
    indicators = [indicator(label, i, facts) for i in spec.get("indicators", [])]
    if len({i["id"] for i in indicators}) != len(indicators):
        raise LeggiError(f"{label}: indicatore duplicato")
    charts = [chart(label, c, facts) for c in spec.get("charts", [])]
    if len({c["id"] for c in charts}) != len(charts):
        raise LeggiError(f"{label}: grafico duplicato")
    for item in spec.get("rejected", []):
        if not all(item.get(k) for k in ("claim", "source", "why")):
            raise LeggiError(f"{label}: fonte scartata senza motivazione")
    return {
        "id": label, "name": spec["name"], "theme": spec.get("theme"), "summary": spec.get("summary"), "law": law,
        "facts": list(facts.values()), "indicators": indicators, "charts": charts, "rejected": spec.get("rejected", []),
        "gaps": spec.get("gaps", []), "votes": spec.get("votes", []),
        "sources": [{"id": k, **v} for k, v in sources.items()],
    }


def build(spec: dict[str, Any], root: Path = ROOT) -> dict[str, Any]:
    measures = [measure(m, root) for m in spec["measures"]]
    if len({m["id"] for m in measures}) != len(measures):
        raise LeggiError("misura duplicata")
    return {"schemaVersion": 1, "version": spec["version"], "observedAt": spec["observedAt"], "method": spec.get("method"), "measures": measures}


def load_spec(path: Path = DEFAULT_SPEC) -> dict[str, Any]:
    return json.loads(path.read_text(encoding="utf-8"))


def serialize(data: dict[str, Any]) -> bytes:
    return (json.dumps(data, ensure_ascii=False, indent=2, sort_keys=True) + "\n").encode("utf-8")


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--spec", type=Path, default=DEFAULT_SPEC)
    parser.add_argument("--write", action="store_true")
    parser.add_argument("--code-sha")
    args = parser.parse_args()
    try:
        payload = serialize(build(load_spec(args.spec)))
    except (LeggiError, FileNotFoundError, KeyError) as error:
        print(f"leggi: {error}", file=sys.stderr)
        return 1
    if args.write:
        if not args.code_sha or not re.fullmatch(r"[0-9a-f]{40}", args.code_sha):
            print("leggi: --write richiede --code-sha di 40 caratteri", file=sys.stderr)
            return 1
        DEFAULT_OUTPUT.write_bytes(payload)
        receipt = {"schemaVersion": 1, "documentPath": DEFAULT_OUTPUT.relative_to(ROOT).as_posix(), "codeSha": args.code_sha,
                   "sourceSha256": sha256(payload), "sourceBytes": len(payload), "version": load_spec(args.spec)["version"]}
        DEFAULT_RECEIPT.write_text(json.dumps(receipt, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"leggi: payload {len(payload)} byte, sha256 {sha256(payload)}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
