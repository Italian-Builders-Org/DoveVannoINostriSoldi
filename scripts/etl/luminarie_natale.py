#!/usr/bin/env python3
"""Luminarie e addobbi di Natale: spesa dei Comuni per abitante dagli affidamenti ANAC.

Legge i ZIP mensili ufficiali dei CIG ANAC dell'anno di pubblicazione (bloccati
per SHA-256 in specs/anac-cig-2007-2025.source.json), le aggiudicazioni ANAC
(specs/anac-awardees.source.json) e la popolazione ISTAT SITUAS gia' nel
repository. Ogni CIG riceve una sola categoria:

- ``incluso``: solo luminarie o addobbi, solo la stagione di Natale indicata,
  stazione appaltante Comune, importo presente, contratto non annullato;
- ``escluso``: con i motivi, per esempio oggetto misto o piu' stagioni;
- ``sospeso``: anomalia aperta da verificare sull'atto (override manuale).

Le eccezioni manuali stanno in specs/luminarie-natale-<anno>.overrides.json e
richiedono sempre un motivo. Un Comune con anche un solo CIG sospeso esce dalla
classifica finche' l'anomalia non e' risolta. Gli importi ANAC sono IVA esclusa.
"""

from __future__ import annotations

import argparse
import csv
import hashlib
import io
import json
import re
import sys
import zipfile
from collections import Counter, defaultdict
from decimal import ROUND_HALF_UP, Decimal, InvalidOperation
from pathlib import Path
from typing import Iterable, Iterator

from istat_residents import istat_tax_code

ROOT = Path(__file__).resolve().parents[2]
CIG_SPEC = ROOT / "scripts" / "etl" / "specs" / "anac-cig-2007-2025.source.json"
AWARDS_SPEC = ROOT / "scripts" / "etl" / "specs" / "anac-awardees.source.json"
GEOGRAPHY = ROOT / "src" / "data" / "generated" / "istat-municipality-geography.json"
DEFAULT_CIG_DIR = ROOT / ".cache" / "anac" / "cig"
DEFAULT_AWARDS = ROOT / ".cache" / "anac" / "aggiudicazioni_csv.zip"

csv.field_size_limit(10**9)


class ContractError(ValueError):
    """Dati di ingresso o di uscita che violano il contratto."""


# Filtro largo sulle righe dei ZIP: tiene tutto cio' che potrebbe riguardare il Natale.
BROAD = re.compile(
    r"LUMINAR|LUMNAR|ADDOBB|NATAL|ALBER[OI] DI NATALE|DECORAZION|LUCI D|"
    r"ILLUMINAZIONE (ARTISTICA|FESTIV|DECORAT|SCENOGRAF|NATAL)|PRESEP|FESTIVIT",
    re.I,
)
THEME = re.compile(
    r"LU[MN]{1,3}I?NARI|ADDOBB|DECORAZION[EI] (NATALIZ|LUMINOS|FESTIV)|DECOR[IO] NATALIZ"
    r"|ALLESTIMENT[OI] (NATALIZ|LUMINOS)|ARREDI NATALIZ|ILLUMINAZION[EI] (NATALIZ|FESTIV|ARTISTIC|DECORAT|SCENOGRAF)"
    r"|ALBER[OI] DI NATALE|LUCI (DI NATALE|NATALIZ|D'ARTISTA|ARTISTICHE|DECORATIVE)"
)
XMAS = re.compile(
    r"NATAL|FESTIVIT[AÀ'`]* ?(NATALIZ|DI FINE ANNO|INVERNAL)|FINE ANNO|CAPODANNO|DICEMBRE|EPIFANIA|FESTE INVERNAL|LUCI D'ARTISTA"
)
# \bESTIV: FESTIVITA' non e' una festa estiva. Le sigle societarie non sono santi.
OTHER_FEAST = re.compile(
    r"PATRON|FESTA (DI|DEL|DELLA|DEI|DELL'|IN ONORE)|FESTEGGIAMENT|IN ONORE|MADONNA|\bESTIV|\bESTATE|VALENTINO"
    r"|CARNEVAL|\bFIERA\b|\bSAGRA\b|PASQU|\bS\. ?(?!R\.?L|P\.?A|N\.?C|A\.?S|C\.?S)[A-Z]{3,}"
    r"|\bSANT[OA']? ?(?!NATALE)[A-Z]{3,}|\bSAN (?!SILVESTRO)[A-Z]{3,}"
)
# \bEVENT(?!UAL): PREVENTIVO ed EVENTUALE non sono eventi; "manifestazione di interesse" e' una procedura.
MIXED = re.compile(
    r"\bEVENT(?!UAL)|SPETTACOL|CONCERT|ANIMAZION|MERCATIN|PATTINAGG|VILLAGGIO|PIROTECN|FUOCHI|\bPALCO|AMPLIFICAZ|AUDIO"
    r"|BABBO NATALE|PRESEP|MANIFESTAZION(?![EI] DI INTERESSE)|INTRATTENIM|\bBANDA|ARTIST[IA] DI STRADA|SPONSORIZZ"
    r"|ILLUMINAZIONE PUBBLICA|PUBBLICA ILLUMINAZIONE|\bIP\b|IMPIANTI ELETTRIC|PIANTE|FLOREAL|FIORI|VERDE PUBBLICO"
)
ANCILLARY = re.compile(
    r"INCARICO PROFESSIONAL|DIREZIONE DELL'ESECUZIONE|COORDINAMENTO DELLA SICUREZZA|ALLACC|FORNITURA ELETTRICA"
    r"|ENERGIA ELETTRICA|FORNITURA TEMPORANEA|FORNITURE TEMPORANEE|PLINTO|OPERE EDILI|OSPITALIT|CASETTE"
)
MULTI = re.compile(r"TRIENN|BIENN|PLURIENN|QUADRIENN|\b[23] ANNI|ANNUALIT[AÀ] 20\d\d ?[-/E] ?20\d\d ?[-/E] ?20\d\d|ACCORDO QUADRO")
SEASON_25 = re.compile(r"2025 ?[/_-] ?(20)?26|(?<!\d)25 ?[/_-] ?26(?!\d)")
SEASON_24 = re.compile(r"2024|\b24 ?[/-] ?25\b|2023")
MULTI_SPAN = re.compile(r"20(2[3-9]) ?[/-] ?20(2[5-9])|\b(2[3-9]) ?[-/] ?(2[5-9])\b")
PAIR = re.compile(r"(?<!\d)(?:20)?(2\d) ?[/_-] ?(?:20)?(2\d)(?!\d)")
BAD_ESITO = re.compile(r"ANNULLAT|REVOCAT|DESERT|NON AGGIUDICAT|SENZA ESITO|INTERROTT")
COMPANY = re.compile(r"S\.? ?R\.? ?L\.? ?S?\.?|S\.? ?P\.? ?A\.?|S\.? ?N\.? ?C\.?|S\.? ?A\.? ?S\.?")
CIG_RE = re.compile(r"^[A-Z0-9]{10}$")
MAX_DURATION_DAYS = 400
DECISIONS = {"include": "incluso", "exclude": "escluso", "suspend": "sospeso"}


def money(value: Decimal) -> str:
    return str(value.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP))


def amount(value: str | None) -> Decimal | None:
    text = (value or "").strip()
    if not text:
        return None
    try:
        parsed = Decimal(text)
    except InvalidOperation as exc:
        raise ContractError(f"importo non numerico: {text!r}") from exc
    if not parsed.is_finite():
        raise ContractError(f"importo non finito: {text!r}")
    return parsed


def span_years(text: str) -> int:
    spans = [int(b) - int(a) for a, b in re.findall(r"DAL(?:L' ?ANNO)? 20(\d\d) AL(?:L' ?ANNO)? 20(\d\d)", text)]
    for match in MULTI_SPAN.finditer(text):
        a, b = (match.group(1), match.group(2)) if match.group(1) else (match.group(3), match.group(4))
        if int(b) > int(a):
            spans.append(int(b) - int(a))
    return max(spans, default=0)


def multi_season(text: str) -> bool:
    pairs = [(int(a), int(b)) for a, b in PAIR.findall(text) if int(b) > int(a)]
    if any(b - a >= 2 for a, b in pairs) or len({a for a, _ in pairs}) > 1:
        return True
    if len(set(re.findall(r"(?<!\d)20(2[3-9]|30)(?!\d)", text))) >= 3:
        return True
    return bool(re.search(r"(?<!\d)20\d\d E 20\d\d(?!\d)", text))


def years_wording_ambiguous(text: str) -> bool:
    """'ANNI 2025-2026' o 'ANNUALITA'' possono indicare due stagioni."""
    return bool(re.search(r"\bANNI\b[^|]{0,12}20\d\d|ANNUALIT", text))


def season(text: str, published: str) -> str:
    """Stagione di Natale a cui si riferisce l'oggetto (anno di dicembre)."""
    if SEASON_25.search(text):
        return "ambiguo-anni" if SEASON_24.search(text) else "2025"
    years = set(re.findall(r"20(2\d)", text))
    if "24" in years or "23" in years:
        return "2024"
    if "26" in years and "25" not in years:
        return "2025" if re.search(r"(GENNAIO|EPIFANIA)[^|]{0,15}2026", text) else "2026"
    if "25" in years:
        if re.search(r"(GENNAIO|EPIFANIA|CARNEVALE)[^|]{0,15}2025", text) and not re.search(r"(NATALE|DICEMBRE)[^|]{0,15}2025", text):
            return "2024"
        return "2025" if published >= "2025-06-01" else "ambiguo-data"
    # Senza anno: da luglio in poi l'affidamento prepara il Natale dello stesso anno.
    return "2025-implicito" if published >= "2025-07-01" else "ambiguo-data"


def classify_row(row: dict[str, str], comuni: dict[str, dict], awards: dict[str, list[dict[str, str]]]) -> dict | None:
    """Classifica un CIG. ``None`` se l'oggetto non riguarda luminarie o addobbi."""
    text = f'{row["oggetto_gara"]} | {row["oggetto_lotto"]}'.upper()
    if not THEME.search(text):
        return None
    cig = row["cig"].strip()
    if not CIG_RE.match(cig):
        raise ContractError(f"CIG non valido: {cig!r}")
    published = row["data_pubblicazione"].strip()[:10]
    owner_cf = istat_tax_code(row["cf_amministrazione_appaltante"].strip())
    delegating = istat_tax_code(row.get("CF_SA_DELEGANTE", "").strip())
    if row.get("FLAG_DELEGA", "").strip() == "1" and delegating in comuni:
        owner_cf = delegating
    comune = comuni.get(owner_cf)
    base = amount(row["importo_lotto"])
    awarded = sorted({value for value in (amount(a.get("importo_aggiudicazione")) for a in awards.get(cig, [])) if value})
    if len(awarded) > 1:
        value, kind = None, "aggiudicazioni-diverse"
    elif awarded:
        value, kind = awarded[0], "aggiudicato"
    else:
        value, kind = base, "base"

    reasons: list[str] = []
    if row.get("DATA_CANCELLAZIONE", "").strip() or row.get("stato", "").strip().upper() != "ATTIVO":
        reasons.append("cancellato")
    if BAD_ESITO.search(row.get("ESITO", "").upper()):
        reasons.append("esito negativo: " + row["ESITO"].strip().lower())
    if comune is None:
        reasons.append("stazione non Comune")
    # In una concessione l'importo ANAC e' il valore del servizio, che puo' essere pagato da
    # sponsor o utenti: non e' spesa del Comune finche' un atto non lo dimostra (override).
    if "CONCESSIONE" in row.get("modalita_realizzazione", "").upper():
        reasons.append("concessione: importo non pagato dal Comune")
    stripped = COMPANY.sub(" ", text)
    for name in {row["denominazione_amministrazione_appaltante"].upper(), (comune or {}).get("name", "").upper()}:
        if name:
            stripped = stripped.replace(name, " ")
    feast = OTHER_FEAST.search(stripped)
    if not XMAS.search(text):
        reasons.append("festa non natalizia: " + feast.group(0) if feast else "senza riferimento al Natale")
    elif feast:
        reasons.append("Natale insieme ad altra festa: " + feast.group(0))
    if mixed := MIXED.search(text):
        reasons.append("oggetto misto: " + mixed.group(0))
    if ancillary := ANCILLARY.search(text):
        reasons.append("spesa accessoria: " + ancillary.group(0))
    if MULTI.search(text) or span_years(text) >= 2 or multi_season(text):
        reasons.append("pluriennale")
    elif years_wording_ambiguous(text):
        reasons.append("anni da verificare")
    duration = row.get("DURATA_PREVISTA", "").strip()
    try:
        if duration and float(duration) > MAX_DURATION_DAYS:
            reasons.append(f"durata oltre {MAX_DURATION_DAYS} giorni: {duration}")
    except ValueError:
        # Una durata non numerica non dimostra una sola stagione: il contratto resta fuori.
        reasons.append(f"durata non leggibile: {duration}")
    found_season = season(text, published)
    if found_season not in ("2025", "2025-implicito"):
        reasons.append("stagione " + found_season)
    if value is None or value <= 0:
        reasons.append("importo assente")

    return {
        "cig": cig,
        "published": published,
        "buyer": row["denominazione_amministrazione_appaltante"].strip(),
        "istat": comune["istatCode"] if comune else None,
        "object": (row["oggetto_lotto"] or row["oggetto_gara"]).strip(),
        "amount": str(value) if value is not None else None,
        "amountKind": kind,
        "procedure": row.get("tipo_scelta_contraente", "").strip(),
        "season": found_season,
        "status": "escluso" if reasons else "incluso",
        "reasons": reasons,
        "_key": (row["importo_lotto"].strip(), row["cf_amministrazione_appaltante"].strip(), text),
    }


ACT_URL = re.compile(r"^https://[^\s]+$")
AMOUNT_RE = re.compile(r"^\d+(\.\d{1,2})?$")


def build_payload(rows: Iterable[dict[str, str]], comuni: dict[str, dict], awards: dict[str, list[dict[str, str]]],
                  overrides: dict[str, dict], *, min_population: int, sources: dict) -> dict:
    by_cig: dict[str, dict] = {}
    for row in rows:
        result = classify_row(row, comuni, awards)
        if result is None:
            continue
        previous = by_cig.get(result["cig"])
        if previous is not None:
            if previous["_key"] != result["_key"]:
                raise ContractError(f"CIG duplicato con dati diversi: {result['cig']}")
            continue
        by_cig[result["cig"]] = result

    for cig, rule in overrides.items():
        if cig not in by_cig:
            raise ContractError(f"override per un CIG assente: {cig}")
        if rule.get("decision") not in DECISIONS or not str(rule.get("reason", "")).strip():
            raise ContractError(f"override senza decisione o motivo: {cig}")
        record = by_cig[cig]
        if rule["decision"] != "exclude" and (record["istat"] is None or record["amount"] is None):
            raise ContractError(f"override non applicabile senza Comune o importo: {cig}")
        record["status"] = DECISIONS[rule["decision"]]
        record["note"] = rule["reason"].strip()
        if "amount" in rule or "act" in rule:
            # ANAC ha un solo importo per CIG e nelle gare con rinnovo comprende anche l'anno dopo:
            # si sostituisce solo con la cifra IVA esclusa di una determina citata con il suo link.
            act = str(rule.get("act", "")).strip()
            raw = str(rule.get("amount", "")).strip()
            if rule["decision"] != "include" or not ACT_URL.match(act) or not AMOUNT_RE.match(raw) or Decimal(raw) <= 0 \
                    or Decimal(raw) >= Decimal(record["amount"]):
                raise ContractError(f"importo da determina non valido per {cig}: serve include, un importo inferiore a quello ANAC e il link all'atto")
            record["anacAmount"] = record["amount"]
            record["amount"] = raw
            record["amountKind"] = "determina"
            record["act"] = act

    by_istat = {c["istatCode"]: c for c in comuni.values()}
    groups: dict[str, list[dict]] = defaultdict(list)
    for record in by_cig.values():
        if record["status"] in ("incluso", "sospeso"):
            groups[record["istat"]].append(record)

    def public(record: dict) -> dict:
        item = {k: record[k] for k in ("cig", "published", "object", "amountKind", "procedure", "season", "status")}
        # ANAC pubblica anche importi con tre decimali: si mostra e si somma il valore al centesimo,
        # il valore originale resta accanto.
        item["amount"] = money(Decimal(record["amount"]))
        if item["amount"] != record["amount"]:
            item["amountSource"] = record["amount"]
        if record.get("note"):
            item["note"] = record["note"]
        if record.get("act"):
            item["anacAmount"] = money(Decimal(record["anacAmount"]))
            item["act"] = record["act"]
        return item

    ranked, suspended = [], []
    for istat, records in groups.items():
        comune = by_istat[istat]
        population = int(comune["residentPopulation"])
        if population <= 0:
            raise ContractError(f"popolazione non valida per {istat}")
        records.sort(key=lambda r: (r["published"], r["cig"]))
        entry = {
            "istat": istat, "name": comune["name"], "regionCode": comune["regionCode"],
            "population": population, "populationYear": int(comune["populationYear"]),
            "contracts": [public(r) for r in records],
        }
        if any(r["status"] == "sospeso" for r in records):
            suspended.append(entry)
            continue
        total = sum(Decimal(c["amount"]) for c in entry["contracts"])
        entry.update({
            "group": "grandi" if population >= min_population else "piccoli",
            "total": money(total), "perCapita": money(total / population),
        })
        ranked.append(entry)

    ranked.sort(key=lambda c: (-Decimal(c["perCapita"]), -Decimal(c["total"]), c["name"]))
    for group in ("grandi", "piccoli"):
        for rank, entry in enumerate((c for c in ranked if c["group"] == group), 1):
            entry["rank"] = rank
    suspended.sort(key=lambda c: c["name"])

    excluded = [r for r in by_cig.values() if r["status"] == "escluso"]
    reasons = Counter(reason.split(":")[0] for r in excluded for reason in (r["reasons"] or ["escluso a mano"]))
    # Solo i contratti dei Comuni in classifica: quelli validi di un Comune sospeso restano fuori dai totali.
    included = [c for entry in ranked for c in entry["contracts"]]
    return {
        "schemaVersion": 1,
        "datasetId": "luminarie-natale-2025",
        "season": "2025/2026",
        "minPopulation": min_population,
        "sources": sources,
        "totals": {
            "candidateContracts": len(by_cig),
            "includedContracts": len(included),
            "excludedContracts": len(excluded),
            "suspendedContracts": sum(1 for r in by_cig.values() if r["status"] == "sospeso"),
            "includedAmount": money(sum((Decimal(c["amount"]) for c in included), Decimal(0))),
            "rankedComuni": len(ranked),
            "exclusionReasons": dict(sorted(reasons.items(), key=lambda kv: (-kv[1], kv[0]))),
        },
        "comuni": ranked,
        "suspended": suspended,
    }


def sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1 << 20), b""):
            digest.update(chunk)
    return digest.hexdigest()


def pinned_cig_archives(cig_dir: Path, year: int, months: Iterable[int] | None = None) -> list[tuple[Path, dict]]:
    """ZIP mensili dei CIG verificati per SHA-256. Senza ``months`` servono tutti e 12 i mesi dell'anno."""
    spec = json.loads(CIG_SPEC.read_text(encoding="utf-8"))
    resources = [r for r in spec["resources"] if r["year"] == year]
    if months is None:
        if len(resources) != 12:
            raise ContractError(f"attesi 12 ZIP mensili per il {year}, trovati {len(resources)}")
    else:
        wanted = sorted(set(months))
        if not wanted or any(m < 1 or m > 12 for m in wanted):
            raise ContractError(f"mesi non validi: {wanted}")
        names = {f"cig_csv_{year}_{m:02d}.zip" for m in wanted}
        resources = [r for r in resources if r["fileName"] in names]
        if len(resources) != len(wanted):
            raise ContractError(f"attesi {len(wanted)} ZIP mensili per il {year}, trovati {len(resources)}")
    out = []
    for resource in resources:
        path = cig_dir / resource["fileName"]
        if not path.is_file():
            raise ContractError(f"manca {path}: scaricalo da {resource['resourceUrl']}")
        if sha256(path) != resource["archiveSha256"]:
            raise ContractError(f"SHA-256 diverso da quello bloccato per {path.name}")
        out.append((path, resource))
    return out


def pinned_awards(path: Path) -> dict:
    spec = json.loads(AWARDS_SPEC.read_text(encoding="utf-8"))
    resource = next((r for r in spec["inputs"].values() if r.get("member", {}).get("name") == "aggiudicazioni_csv.csv"), None)
    if resource is None:
        raise ContractError("spec delle aggiudicazioni ANAC non trovata")
    if sha256(path) != resource["archiveSha256"]:
        raise ContractError(f"SHA-256 diverso da quello bloccato per {path.name}")
    return resource


def iter_zip_rows(path: Path) -> Iterator[dict[str, str]]:
    with zipfile.ZipFile(path) as archive:
        name = archive.namelist()[0]
        with archive.open(name) as handle:
            yield from csv.DictReader(io.TextIOWrapper(handle, encoding="utf-8-sig", newline=""), delimiter=";")


def load_awards(path: Path, cigs: set[str]) -> dict[str, list[dict[str, str]]]:
    awards: dict[str, list[dict[str, str]]] = defaultdict(list)
    for row in iter_zip_rows(path):
        if row["cig"] in cigs:
            awards[row["cig"]].append({"importo_aggiudicazione": row["importo_aggiudicazione"]})
    return awards


def load_comuni(year: int) -> tuple[dict[str, dict], str, list[str]]:
    """Comuni per codice fiscale. Quelli senza codice fiscale non sono abbinabili ai CIG e vengono dichiarati."""
    geography = json.loads(GEOGRAPHY.read_text(encoding="utf-8"))
    columns = geography["columns"]
    rows = next(y for y in geography["years"] if y["year"] == year)["rows"]
    comuni: dict[str, dict] = {}
    missing: list[str] = []
    for raw in rows:
        record = dict(zip(columns, raw))
        if not record["taxCode"]:
            missing.append(record["name"])
            continue
        if record["taxCode"] in comuni:
            raise ContractError(f"codice fiscale duplicato nella geografia ISTAT: {record['taxCode']}")
        comuni[record["taxCode"]] = record
    return comuni, geography["generatedAt"], sorted(missing)


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--cig-dir", type=Path, default=DEFAULT_CIG_DIR)
    parser.add_argument("--awards", type=Path, default=DEFAULT_AWARDS)
    parser.add_argument("--year", type=int, default=2025)
    parser.add_argument("--min-population", type=int, default=5000)
    parser.add_argument("--out", type=Path, default=ROOT / "src" / "content" / "studies" / "luminarie-natale-2025.json")
    parser.add_argument("--check", action="store_true", help="non scrive: fallisce se l'output committato e' diverso")
    args = parser.parse_args()

    overrides_path = ROOT / "scripts" / "etl" / "specs" / f"luminarie-natale-{args.year}.overrides.json"
    overrides = json.loads(overrides_path.read_text(encoding="utf-8"))["overrides"]
    archives = pinned_cig_archives(args.cig_dir, args.year)
    awards_resource = pinned_awards(args.awards)
    comuni, geography_generated, without_tax_code = load_comuni(args.year)

    candidates = [row for path, _ in archives for row in iter_zip_rows(path)
                  if BROAD.search(f"{row['oggetto_gara']} | {row['oggetto_lotto']}")]
    awards = load_awards(args.awards, {row["cig"] for row in candidates})
    sources = {
        "cigArchives": [{"fileName": r["fileName"], "resourceUrl": r["resourceUrl"], "sha256": r["archiveSha256"]} for _, r in archives],
        "awards": {"resourceUrl": awards_resource["resourceUrl"], "sha256": awards_resource["archiveSha256"],
                   "sourceLastModified": awards_resource["sourceLastModified"]},
        "population": {"datasetId": "istat-municipality-geography", "generatedAt": geography_generated, "year": args.year,
                       "comuniWithoutTaxCode": without_tax_code},
        "overrides": f"scripts/etl/specs/{overrides_path.name}",
        "cigDetailUrl": "https://dati.anticorruzione.it/superset/dashboard/dettaglio_cig/?cig=",
    }
    payload = build_payload(candidates, comuni, awards, overrides, min_population=args.min_population, sources=sources)
    text = json.dumps(payload, ensure_ascii=False, indent=1) + "\n"
    if args.check:
        if not args.out.is_file() or args.out.read_text(encoding="utf-8") != text:
            print(f"{args.out} non corrisponde all'ETL", file=sys.stderr)
            return 1
        return 0
    args.out.write_text(text, encoding="utf-8")
    totals = payload["totals"]
    print(f"inclusi {totals['includedContracts']}, esclusi {totals['excludedContracts']}, sospesi {totals['suspendedContracts']}, "
          f"Comuni in classifica {totals['rankedComuni']}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
