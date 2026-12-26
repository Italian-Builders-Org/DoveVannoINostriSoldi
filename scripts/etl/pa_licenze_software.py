#!/usr/bin/env python3
"""Public administration spending on software licences, from three official sources.

Issue #886. Three measures that answer different questions and are never
added together:

1. Consip, orders under framework conventions for software licences
   (Microsoft Enterprise Agreement, Licenze Software Multibrand, Prodotti
   Software On Premise) and MePA orders in the "Licenze software" category.
   Ordered amounts declared by Consip, CC BY 4.0, per year, convention,
   vendor (read from the lot name) and type of administration.
2. ANAC, awards of procedures with a CPV code of division 48 ("pacchetti
   software e sistemi di informazione") published in 2025, from the ANAC
   artefacts already locked in the repository: per CPV code, vendor (only
   single-operator awards) and contracting entity. Award amounts, not
   payments; Consip orders reappear here as derived CIGs.
3. SIOPE, cash payments of local health authorities under the SSN code 5205
   "Licenze software", the only SIOPE source with a licence code.
4. Consip, orders under the Public Cloud framework agreements (IaaS, PaaS and
   SaaS subscriptions), per year, service and provider named in the lot
   (issue #1012). Cloud Enabling and application services are consulting and
   stay out.
5. ANAC, 2025 CIGs that name an AI product (OpenAI, Copilot, Gemini, Claude,
   DeepL). Every candidate is reviewed in a classification file; only awarded
   AI-only contracts are summed, with the award amount when ANAC publishes one.

The full payload is not versioned: it is imported into dvns_snapshots and the
site checks it against the committed receipt, as for /manovra.
"""

from __future__ import annotations

import argparse
import csv
import gzip
import hashlib
import io
import json
import re
import sys
import urllib.request
import zipfile
import html as htmlmod
from collections import defaultdict
from decimal import Decimal, InvalidOperation
from pathlib import Path
from typing import Any, Iterable

ROOT = Path(__file__).resolve().parents[2]
DEFAULT_SPEC = ROOT / "scripts/etl/specs/pa-licenze-software.source.json"
DEFAULT_CACHE = ROOT / ".cache/pa-licenze-software"
DEFAULT_OUTPUT = ROOT / "src/data/generated/pa-licenze-software.json"
DEFAULT_RECEIPT = ROOT / "src/data/generated/pa-licenze-software.receipt.json"
CPV_DIR = ROOT / "src/data/generated/anac-procurement-cpv"
AWARDS_DIR = ROOT / "src/data/generated/anac-entity-procurement-page"
SIOPE_FILE = ROOT / "src/data/generated/siope-nonmunicipal-detail.json"
DEFAULT_CIG_DIR = ROOT / ".cache/anac/cig"
DEFAULT_AWARDS = ROOT / ".cache/anac/aggiudicazioni_csv.zip"
USER_AGENT = "Mozilla/5.0 (compatible; dvns-etl/1.0)"
TOP = 10


class LicenceError(ValueError):
    """A source or a classification drifted: publication is blocked."""


def sha256_bytes(payload: bytes) -> str:
    return hashlib.sha256(payload).hexdigest()


def cents(value: str) -> int:
    """Consip amounts: '280486,82', '-87004,8' or '317213453' (euro) to integer cents, exactly."""
    text = value.strip()
    if not text:
        return 0
    if "," in text:
        text = text.replace(".", "").replace(",", ".")
    try:
        amount = Decimal(text)
    except InvalidOperation as error:
        raise LicenceError(f"importo non numerico: {value!r}") from error
    # Consip publishes reversals as negative amounts: they count with their sign,
    # as in consip_ordini_snapshot.py.
    return int((amount * 100).to_integral_value())


def count(value: str) -> int:
    text = value.strip()
    if not text:
        return 0
    if not text.isdigit():
        raise LicenceError(f"conteggio non numerico: {value!r}")
    return int(text)


# ── Consip ───────────────────────────────────────────────────────────────────

def read_asset(spec: dict[str, Any], key: str, cache: Path) -> list[dict[str, str]]:
    asset = spec["consip"]["assets"][key]
    payload = (cache / asset["file"]).read_bytes()
    if len(payload) != asset["bytes"] or sha256_bytes(payload) != asset["sha256"]:
        raise LicenceError(f"Consip {key}: byte o SHA-256 diversi dal source lock")
    reader = csv.DictReader(io.StringIO(payload.decode(spec["consip"]["encoding"]), newline=""))
    if reader.fieldnames != asset["headers"]:
        raise LicenceError(f"Consip {key}: intestazioni inattese {reader.fieldnames}")
    return list(reader)


def convention_family(name: str, spec: dict[str, Any]) -> str | None:
    for family in spec["consip"]["families"]:
        if name.upper().startswith(family["prefix"]):
            return family["id"]
    return None


def lot_vendor(family: str, lot: str, spec: dict[str, Any]) -> dict[str, Any]:
    if family == "microsoft-ea":
        return {"vendor": "Microsoft", "openSource": False}
    text = re.sub(r"\s+", " ", lot.upper())
    matches = [rule for rule in spec["consip"]["vendors"] if re.search(rule["pattern"], text)]
    if len(matches) != 1:
        raise LicenceError(f"lotto {lot!r}: {len(matches)} vendor riconosciuti, atteso 1")
    return {"vendor": matches[0]["vendor"], "openSource": matches[0]["openSource"]}


def add(bucket: dict[str, dict[str, int]], key: str, amount: int, orders: int) -> None:
    entry = bucket.setdefault(key, {"cents": 0, "orders": 0})
    entry["cents"] += amount
    entry["orders"] += orders


def ranked(bucket: dict[str, dict[str, int]], label: str) -> list[dict[str, Any]]:
    return [
        {label: key, "cents": value["cents"], "orders": value["orders"]}
        for key, value in sorted(bucket.items(), key=lambda item: (-item[1]["cents"], item[0]))
    ]


def consip_conventions(spec: dict[str, Any], cache: Path) -> list[dict[str, Any]]:
    """Each group of the open data has one row with the count and one with the amount: both are summed."""
    years = []
    for year in spec["consip"]["years"]:
        rows = read_asset(spec, f"convenzioni-{year}", cache)
        by_vendor: dict[str, dict[str, int]] = {}
        by_convention: dict[str, dict[str, int]] = {}
        by_type: dict[str, dict[str, int]] = {}
        open_source = set()
        all_cents = 0
        for row in rows:
            if row["#Anno_Riferimento"] != str(year):
                raise LicenceError(f"Consip convenzioni {year}: riga di un altro anno")
            amount, orders = cents(row["Importo_Ordinato"]), count(row["Numero_Ordini"])
            all_cents += amount
            family = convention_family(row["Convenzione"], spec)
            if family is None:
                continue
            vendor = lot_vendor(family, row["Lotto"], spec)
            if vendor["openSource"]:
                open_source.add(vendor["vendor"])
            add(by_vendor, vendor["vendor"], amount, orders)
            add(by_convention, re.sub(r"\s+", " ", row["Convenzione"].strip()), amount, orders)
            add(by_type, row["Tipologia_Amministrazione"].strip(), amount, orders)
        total = sum(entry["cents"] for entry in by_vendor.values())
        years.append({
            "year": year,
            "cents": total,
            "orders": sum(entry["orders"] for entry in by_vendor.values()),
            "allConventionsCents": all_cents,
            "byVendor": [
                {**entry, "openSource": entry["vendor"] in open_source}
                for entry in ranked(by_vendor, "vendor")
            ],
            "byConvention": ranked(by_convention, "convention"),
            "byAdministrationType": ranked(by_type, "type"),
        })
    return years


def consip_mepa(spec: dict[str, Any], cache: Path) -> list[dict[str, Any]]:
    categories = set(spec["consip"]["mepaCategories"])
    years = []
    for year in spec["consip"]["years"]:
        rows = read_asset(spec, f"mepa-{year}", cache)
        by_type: dict[str, dict[str, int]] = {}
        seen = set()
        all_cents = 0
        counted = False
        for row in rows:
            amount, orders = cents(row["Valore_economico_Ordini"]), count(row["N_Ordini"])
            all_cents += amount
            if row["Categoria_Abilitazione"].strip() not in categories:
                continue
            seen.add(row["Categoria_Abilitazione"].strip())
            counted = counted or bool(row["N_Ordini"].strip())
            add(by_type, row["Tipologia_Amministrazione"].strip(), amount, orders)
        if seen != categories:
            raise LicenceError(f"MePA {year}: categorie assenti {sorted(categories - seen)}")
        # The licence rows of the MePA files carry the amount without the order
        # count: an unpublished count stays null, it is not zero.
        types = ranked(by_type, "type")
        if not counted:
            for entry in types:
                entry["orders"] = None
        years.append({
            "year": year,
            "cents": sum(entry["cents"] for entry in by_type.values()),
            "orders": sum(entry["orders"] for entry in by_type.values()) if counted else None,
            "allMepaCents": all_cents,
            "byAdministrationType": types,
        })
    return years


# ── Consip Public Cloud ──────────────────────────────────────────────────────

def cloud_service(agreement: str, spec: dict[str, Any]) -> str | None:
    """Service of a Public Cloud agreement; None outside the perimeter, error if unknown."""
    name = re.sub(r"\s+", " ", agreement.strip().upper())
    cloud = spec["consip"]["cloud"]
    if not name.startswith(cloud["prefix"]):
        return None
    matches = [service["id"] for service in cloud["services"] if name.startswith(service["prefix"])]
    if len(matches) != 1:
        raise LicenceError(f"accordo quadro cloud non classificato: {agreement!r}")
    return matches[0]


def cloud_vendor(agreement: str, lot: str, spec: dict[str, Any]) -> str | None:
    """Provider named in the lot (or in the agreement); None when Consip does not name one."""
    text = re.sub(r"\s+", " ", f"{agreement} {lot}".upper())
    names = {rule["vendor"] for rule in spec["consip"]["cloud"]["vendors"] if re.search(rule["pattern"], text)}
    if len(names) > 1:
        raise LicenceError(f"lotto cloud con più fornitori: {lot!r}")
    return names.pop() if names else None


def consip_cloud(spec: dict[str, Any], cache: Path) -> list[dict[str, Any]]:
    years = []
    order = {service["id"]: index for index, service in enumerate(spec["consip"]["cloud"]["services"])}
    for year in spec["consip"]["years"]:
        rows = read_asset(spec, f"accordi-quadro-{year}", cache)
        by_service: dict[str, dict[str, int]] = {}
        by_vendor: dict[str | None, dict[str, int]] = {}
        for row in rows:
            if row["#Anno_Riferimento"] != str(year):
                raise LicenceError(f"Consip accordi quadro {year}: riga di un altro anno")
            service = cloud_service(row["Accordo_Quadro"], spec)
            if service is None:
                continue
            amount, orders = cents(row["Valore_economico_ordini"]), count(row["N_Ordini"])
            add(by_service, service, amount, orders)
            vendor = cloud_vendor(row["Accordo_Quadro"], row["Lotto"], spec)
            entry = by_vendor.setdefault(vendor, {"cents": 0, "orders": 0})
            entry["cents"] += amount
            entry["orders"] += orders
        years.append({
            "year": year,
            "cents": sum(entry["cents"] for entry in by_service.values()),
            "orders": sum(entry["orders"] for entry in by_service.values()),
            "byService": [
                {"service": key, "cents": value["cents"], "orders": value["orders"]}
                for key, value in sorted(by_service.items(), key=lambda item: (-item[1]["cents"], order[item[0]]))
            ],
            # The unnamed bucket sorts by amount like the others: hiding it would overstate the named share.
            "byVendor": [
                {"vendor": key, "cents": value["cents"], "orders": value["orders"]}
                for key, value in sorted(by_vendor.items(), key=lambda item: (-item[1]["cents"], item[0] or ""))
            ],
        })
    return years


# ── ANAC, prodotti di intelligenza artificiale ───────────────────────────────

CIG_RE = re.compile(r"^[0-9A-Z]{10}$")
CANCELLED = re.compile(r"ANNULL|REVOC|DESERT|NON AGGIUDICAT")
IA_COUNTED_CLASS = "ia"


def clean_text(value: str) -> str:
    return re.sub(r"\s+", " ", htmlmod.unescape(value or "")).strip()


def ia_products(row: dict[str, str], spec: dict[str, Any]) -> list[str]:
    """Products named in the lot or in the tender object, each field read on its own."""
    fields = [clean_text(row["oggetto_lotto"]).upper(), clean_text(row["oggetto_gara"]).upper()]
    return [
        product["id"] for product in spec["ia"]["products"]
        if any(re.search(product["pattern"], field) for field in fields)
    ]


def ia_candidates(rows: Iterable[dict[str, str]], spec: dict[str, Any]) -> dict[str, dict[str, Any]]:
    """One record per CIG. ANAC repeats a CIG once per CPV code: the repeats must agree."""
    found: dict[str, dict[str, Any]] = {}
    for row in rows:
        products = ia_products(row, spec)
        if not products:
            continue
        cig = row["cig"].strip()
        if not CIG_RE.match(cig):
            raise LicenceError(f"ANAC: CIG non valido {cig!r}")
        record = {
            "cig": cig,
            "products": products,
            "lot": clean_text(row["oggetto_lotto"]),
            "tender": clean_text(row["oggetto_gara"]),
            "base": row["importo_lotto"].strip(),
            "buyerCf": row["cf_amministrazione_appaltante"].strip(),
            "buyer": clean_text(row["denominazione_amministrazione_appaltante"]),
            "delegating": row.get("CF_SA_DELEGANTE", "").strip() if row.get("FLAG_DELEGA", "").strip() == "1" else "",
            "published": row["data_pubblicazione"].strip()[:10],
            "procedure": clean_text(row["tipo_scelta_contraente"]),
            "outcome": row.get("ESITO", "").strip().upper(),
            "cancelled": bool(row.get("DATA_CANCELLAZIONE", "").strip()) or row.get("stato", "").strip().upper() != "ATTIVO",
        }
        previous = found.get(cig)
        if previous is not None:
            if previous != record:
                raise LicenceError(f"ANAC: CIG {cig} ripetuto con dati diversi")
            continue
        found[cig] = record
    return found


def euro_cents(value: str) -> int | None:
    text = (value or "").strip()
    if not text:
        return None
    try:
        amount = Decimal(text)
    except InvalidOperation as error:
        raise LicenceError(f"ANAC: importo non numerico {value!r}") from error
    return int((amount * 100).to_integral_value())


def buyer_group(code: str | None, spec: dict[str, Any]) -> str:
    if code is None:
        return spec["ia"]["unlistedBuyer"]["id"]
    for group in spec["ia"]["buyerGroups"]:
        if code in group["codes"]:
            return group["id"]
    raise LicenceError(f"IPA: categoria {code!r} senza gruppo")


def ia_status(record: dict[str, Any], awards: dict[str, list[str]]) -> tuple[str, int | None, str | None]:
    """Status, amount in cents and amount kind of a CIG; only 'conteggiato' is summed."""
    if record["cancelled"] or CANCELLED.search(record["outcome"]):
        return "annullato", None, None
    if record["outcome"] != "AGGIUDICATA":
        return "senza-esito", None, None
    awarded = sorted({value for value in (euro_cents(raw) for raw in awards.get(record["cig"], [])) if value})
    if len(awarded) > 1:
        return "importi-diversi", None, None
    if awarded:
        return "conteggiato", awarded[0], "aggiudicato"
    base = euro_cents(record["base"])
    if not base or base <= 0:
        return "senza-importo", None, None
    return "conteggiato", base, "base"


def ia_section(
    candidates: dict[str, dict[str, Any]],
    classification: dict[str, Any],
    awards: dict[str, list[str]],
    buyers: dict[str, str],
    spec: dict[str, Any],
) -> dict[str, Any]:
    decisions = classification["decisions"]
    missing = sorted(set(candidates) - set(decisions))
    if missing:
        raise LicenceError(f"IA: CIG non classificati {missing[:5]} (totale {len(missing)})")
    stale = sorted(set(decisions) - set(candidates))
    if stale:
        raise LicenceError(f"IA: classificazione per CIG non più presenti {stale[:5]}")
    for cig, decision in decisions.items():
        if decision.get("class") not in classification["classes"]:
            raise LicenceError(f"IA: classe sconosciuta per {cig}")
        if decision["class"] != IA_COUNTED_CLASS and not str(decision.get("reason", "")).strip():
            raise LicenceError(f"IA: manca il motivo per {cig}")

    multi = spec["ia"]["multiProduct"]["id"]
    by_class: dict[str, int] = defaultdict(int)
    not_counted: dict[str, int] = defaultdict(int)
    by_product: dict[str, dict[str, int]] = {}
    by_group: dict[str, dict[str, int]] = {}
    contracts: list[dict[str, Any]] = []
    frameworks: list[dict[str, Any]] = []
    for cig, record in sorted(candidates.items()):
        kind = decisions[cig]["class"]
        by_class[kind] += 1
        product = record["products"][0] if len(record["products"]) == 1 else multi
        buyer_cf = record["delegating"] if record["delegating"] in buyers else record["buyerCf"]
        group = buyer_group(buyers.get(buyer_cf), spec)
        if kind == "accordo-quadro":
            frameworks.append({
                "cig": cig, "buyer": record["buyer"], "object": record["lot"] or record["tender"],
                "cents": euro_cents(record["base"]), "procedure": record["procedure"],
                "published": record["published"], "note": decisions[cig]["reason"],
            })
            continue
        if kind != IA_COUNTED_CLASS:
            continue
        status, amount, amount_kind = ia_status(record, awards)
        if status != "conteggiato":
            not_counted[status] += 1
            continue
        add(by_product, product, amount, 1)
        add(by_group, group, amount, 1)
        contracts.append({
            "cig": cig, "buyer": record["buyer"], "group": group, "product": product,
            "object": record["lot"] or record["tender"], "cents": amount, "amountKind": amount_kind,
            "procedure": record["procedure"], "published": record["published"],
        })
    contracts.sort(key=lambda item: (-item["cents"], item["cig"]))
    class_order = list(classification["classes"])
    return {
        "candidates": len(candidates),
        "byClass": [{"class": key, "cigs": by_class[key]} for key in class_order if by_class[key]],
        "counted": {
            "cents": sum(item["cents"] for item in contracts),
            "cigs": len(contracts),
            "buyers": len({(item["buyer"], item["group"]) for item in contracts}),
            "awardedCigs": sum(1 for item in contracts if item["amountKind"] == "aggiudicato"),
            "baseCigs": sum(1 for item in contracts if item["amountKind"] == "base"),
        },
        "notCounted": [{"status": key, "cigs": value} for key, value in sorted(not_counted.items(), key=lambda item: (-item[1], item[0]))],
        "byProduct": [{"product": e["product"], "cents": e["cents"], "cigs": e["orders"]} for e in ranked(by_product, "product")],
        "byBuyerGroup": [{"group": e["group"], "cents": e["cents"], "cigs": e["orders"]} for e in ranked(by_group, "group")],
        "contracts": contracts,
        "frameworks": frameworks,
    }


def sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1 << 20), b""):
            digest.update(chunk)
    return digest.hexdigest()


def iter_zip_rows(path: Path) -> Iterable[dict[str, str]]:
    with zipfile.ZipFile(path) as archive:
        names = archive.namelist()
        if len(names) != 1:
            raise LicenceError(f"{path.name}: atteso un solo file nello ZIP")
        with archive.open(names[0]) as handle:
            yield from csv.DictReader(io.TextIOWrapper(handle, encoding="utf-8-sig", newline=""), delimiter=";")


def pinned_cig_archives(spec: dict[str, Any], cig_dir: Path) -> list[dict[str, Any]]:
    resources = [r for r in json.loads((ROOT / spec["ia"]["cigSpec"]).read_text(encoding="utf-8"))["resources"] if r["year"] == spec["ia"]["year"]]
    if len(resources) != 12:
        raise LicenceError(f"ANAC CIG: attesi 12 ZIP mensili, trovati {len(resources)}")
    for resource in resources:
        path = cig_dir / resource["fileName"]
        if not path.is_file():
            raise LicenceError(f"manca {path}: scaricalo da {resource['resourceUrl']}")
        if sha256_file(path) != resource["archiveSha256"]:
            raise LicenceError(f"ANAC CIG: SHA-256 diverso per {path.name}")
    return resources


def pinned_awards(spec: dict[str, Any], path: Path) -> dict[str, Any]:
    resource = json.loads((ROOT / spec["ia"]["awardsSpec"]).read_text(encoding="utf-8"))["inputs"]["awards"]
    if not path.is_file():
        raise LicenceError(f"manca {path}: scaricalo da {resource['resourceUrl']}")
    if sha256_file(path) != resource["archiveSha256"]:
        raise LicenceError("ANAC aggiudicazioni: SHA-256 diverso dal source lock")
    return resource


def ipa_categories(spec: dict[str, Any], cache: Path) -> dict[str, str]:
    """Tax code to IPA category. Every category of the official list must have a group."""
    asset = spec["ia"]["ipaCategories"]
    payload = (cache / asset["file"]).read_bytes()
    if len(payload) != asset["bytes"] or sha256_bytes(payload) != asset["sha256"]:
        raise LicenceError("IPA categorie: byte o SHA-256 diversi dal source lock")
    official = {row["Codice_categoria"].strip() for row in csv.DictReader(io.StringIO(payload.decode("utf-8-sig"), newline=""))}
    mapped = [code for group in spec["ia"]["buyerGroups"] for code in group["codes"]]
    if len(mapped) != len(set(mapped)) or set(mapped) != official:
        raise LicenceError("IPA categorie: i gruppi non coprono esattamente le categorie ufficiali")
    ipa = spec["ipa"]
    payload = (cache / ipa["file"]).read_bytes()
    if len(payload) != ipa["bytes"] or sha256_bytes(payload) != ipa["sha256"]:
        raise LicenceError("IPA: byte o SHA-256 diversi dal source lock")
    result: dict[str, str] = {}
    for row in csv.DictReader(io.StringIO(payload.decode("utf-8-sig"), newline="")):
        tax_code, code = row["Codice_fiscale_ente"].strip(), row["Codice_Categoria"].strip()
        if not tax_code:
            continue
        if code not in official:
            raise LicenceError(f"IPA: categoria {code!r} assente dall'elenco ufficiale")
        if result.setdefault(tax_code, code) != code:
            raise LicenceError(f"IPA: codice fiscale {tax_code} con categorie diverse")
    return result


def anac_ia(spec: dict[str, Any], cache: Path, cig_dir: Path, awards_path: Path) -> dict[str, Any]:
    resources = pinned_cig_archives(spec, cig_dir)
    awards_resource = pinned_awards(spec, awards_path)
    classification_path = ROOT / spec["ia"]["classification"]
    classification = json.loads(classification_path.read_text(encoding="utf-8"))
    rows = (row for resource in resources for row in iter_zip_rows(cig_dir / resource["fileName"]))
    candidates = ia_candidates(rows, spec)
    awards: dict[str, list[str]] = defaultdict(list)
    for row in iter_zip_rows(awards_path):
        if row["cig"] in candidates:
            awards[row["cig"]].append(row["importo_aggiudicazione"])
    section = ia_section(candidates, classification, awards, ipa_categories(spec, cache), spec)
    section["cohort"] = spec["ia"]["cohort"]
    section["artefacts"] = {
        "cigArchives": [{"fileName": r["fileName"], "sha256": r["archiveSha256"]} for r in resources],
        "awardsSha256": awards_resource["archiveSha256"],
        "awardsLastModified": awards_resource["sourceLastModified"],
        "classificationSha256": sha256_bytes(classification_path.read_bytes()),
        "classificationPath": spec["ia"]["classification"],
    }
    return section


# ── ANAC ─────────────────────────────────────────────────────────────────────

def jsonl_gz(path: Path) -> Iterable[dict[str, Any]]:
    with gzip.open(path, "rt", encoding="utf-8") as handle:
        for line in handle:
            if line.strip():
                yield json.loads(line)


def verify_shards(directory: Path) -> str:
    """Shards must match their own meta.json; returns the meta digest for provenance."""
    meta_bytes = (directory / "meta.json").read_bytes()
    meta = json.loads(meta_bytes)
    shard_dir = directory / "entities" if (directory / "entities").is_dir() else directory
    for shard in meta.get("shards", []):
        payload = (shard_dir / f"{shard['id']}.jsonl.gz").read_bytes()
        if sha256_bytes(payload) != shard["sha256"]:
            raise LicenceError(f"{directory.name}: shard {shard['id']} diverso da meta.json")
    return sha256_bytes(meta_bytes)


def normalized_vendor(name: str) -> str:
    text = re.sub(r"[^A-Z0-9 ]", " ", name.upper())
    text = re.sub(r"\b(S ?R ?L|S ?P ?A|S ?A ?S|S ?N ?C|SOCIETA|A SOCIO UNICO|UNIPERSONALE|IN SIGLA)\b", " ", text)
    return re.sub(r"\s+", " ", text).strip()


CPV_WITHOUT_LABEL = "DESCRIZIONE NON INDICATA DA ANAC"


def canonical_cpv(entries: dict[str, tuple[str, str]]) -> dict[str, tuple[str, str]]:
    """Give every CIG the full CPV code (with check digit) and its official label.

    Some ANAC rows carry the bare eight digits and no description ("48218000",
    ""), others the full form ("48218000-9", "PACCHETTI ..."). Both are the same
    code: the bare form joins the full one seen in the same source. A bare code
    with no full form, two different check digits, or a malformed code stop the
    run instead of publishing a code the contract cannot verify.
    """
    full: dict[str, str] = {}
    labels: dict[str, dict[str, int]] = defaultdict(lambda: defaultdict(int))
    for code, label in entries.values():
        match = re.fullmatch(r"(\d{8})(?:-(\d))?", code)
        if match is None:
            raise LicenceError(f"ANAC: codice CPV non valido {code!r}")
        if match.group(2) is None:
            continue
        if full.setdefault(match.group(1), code) != code:
            raise LicenceError(f"ANAC: cifre di controllo diverse per il CPV {match.group(1)}")
        if label:
            labels[code][label] += 1
    result: dict[str, tuple[str, str]] = {}
    for cig, (code, _label) in entries.items():
        canonical = full.get(code[:8], code)
        names = labels.get(canonical)
        label = sorted(names.items(), key=lambda item: (-item[1], item[0]))[0][0] if names else CPV_WITHOUT_LABEL
        result[cig] = (canonical, label)
    return result


def anac_division(spec: dict[str, Any], ipa_names: dict[str, str]) -> dict[str, Any]:
    division = spec["anac"]["cpvDivision"]
    cpv_meta = verify_shards(CPV_DIR)
    awards_meta = verify_shards(AWARDS_DIR)
    cpv_by_cig: dict[str, tuple[str, str]] = {}
    for shard in sorted(CPV_DIR.glob("*.jsonl.gz")):
        for entity in jsonl_gz(shard):
            for procedure in entity["procedures"]:
                code = procedure["rawCode"]
                if code.startswith(division):
                    cpv_by_cig[procedure["cig"]] = (code, procedure["description"])
    cpv_by_cig = canonical_cpv(cpv_by_cig)
    by_code: dict[str, dict[str, Any]] = {}
    by_entity: dict[str, dict[str, int]] = {}
    vendor_totals: dict[str, dict[str, int]] = {}
    vendor_names: dict[str, dict[str, int]] = defaultdict(lambda: defaultdict(int))
    largest: list[dict[str, Any]] = []
    total = attributed = awards = 0
    for shard in sorted((AWARDS_DIR / "entities").glob("*.jsonl.gz")):
        for entity in jsonl_gz(shard):
            names = {operator["ref"]: operator["name"] for operator in entity["operators"]}
            for award in entity["awards"]:
                cpv = cpv_by_cig.get(award["cig"])
                if cpv is None or not award["amountStatus"].startswith("positive"):
                    continue
                amount = int((Decimal(award["amount"]) * 100).to_integral_value())
                awards += 1
                total += amount
                code = by_code.setdefault(cpv[0], {"code": cpv[0], "label": cpv[1], "cents": 0, "awards": 0})
                code["cents"] += amount
                code["awards"] += 1
                add(by_entity, entity["codiceIpa"], amount, 1)
                vendor = None
                if award["attribution"] == "single-operator" and len(award["operatorRefs"]) == 1:
                    vendor = names[award["operatorRefs"][0]]
                    key = normalized_vendor(vendor)
                    attributed += amount
                    add(vendor_totals, key, amount, 1)
                    vendor_names[key][vendor] += 1
                largest.append({
                    "cig": award["cig"],
                    "codiceIpa": entity["codiceIpa"],
                    "entity": ipa_names.get(entity["codiceIpa"]),
                    "vendor": vendor,
                    "cpv": cpv[0],
                    "cents": amount,
                    "awardedAt": award["awardedAt"],
                })
    if not awards:
        raise LicenceError("ANAC: nessuna aggiudicazione nella divisione CPV")
    display = {key: sorted(names.items(), key=lambda item: (-item[1], item[0]))[0][0] for key, names in vendor_names.items()}
    largest.sort(key=lambda item: (-item["cents"], item["cig"]))
    return {
        "cohort": spec["anac"]["cohort"],
        "cpvDivision": division,
        "cents": total,
        "awards": awards,
        "attributedCents": attributed,
        "byCpv": sorted(by_code.values(), key=lambda item: (-item["cents"], item["code"]))[:15],
        "topVendors": [
            {"vendor": display[entry["vendor"]], "cents": entry["cents"], "awards": entry["orders"]}
            for entry in ranked(vendor_totals, "vendor")[:TOP]
        ],
        "topEntities": [
            {"codiceIpa": entry["codiceIpa"], "entity": ipa_names.get(entry["codiceIpa"]), "cents": entry["cents"], "awards": entry["orders"]}
            for entry in ranked(by_entity, "codiceIpa")[:TOP]
        ],
        "largestAwards": largest[:TOP],
        "artefacts": {"cpvMetaSha256": cpv_meta, "awardsMetaSha256": awards_meta},
    }


def ipa_names(spec: dict[str, Any], cache: Path) -> dict[str, str]:
    asset = spec["ipa"]
    payload = (cache / asset["file"]).read_bytes()
    if len(payload) != asset["bytes"] or sha256_bytes(payload) != asset["sha256"]:
        raise LicenceError("IPA: byte o SHA-256 diversi dal source lock")
    reader = csv.DictReader(io.StringIO(payload.decode("utf-8-sig"), newline=""))
    return {row["Codice_IPA"]: row["Denominazione_ente"].strip() for row in reader}


# ── SIOPE ────────────────────────────────────────────────────────────────────

def siope_licences(spec: dict[str, Any]) -> dict[str, Any]:
    code = spec["siope"]["code"]
    payload = SIOPE_FILE.read_bytes()
    data = json.loads(payload)
    if data["unit"] != "EUR-cent" or data["accountingBasis"] != "cash":
        raise LicenceError("SIOPE: unità o base contabile inattese")
    years: dict[int, dict[str, Any]] = {}

    def walk(node: Any, year: int, entity: str) -> None:
        if isinstance(node, dict):
            if node.get("code") == code:
                if node.get("label") != spec["siope"]["label"]:
                    raise LicenceError(f"SIOPE: etichetta del codice {code} cambiata")
                entry = years.setdefault(year, {"year": year, "cents": 0, "entities": set(), "months": None})
                entry["cents"] += node["amountCents"]
                entry["entities"].add(entity)
            for value in node.values():
                walk(value, year, entity)
        elif isinstance(node, list):
            for value in node:
                walk(value, year, entity)

    months: dict[int, list[int]] = {}
    for entity in data["entities"]:
        for year in entity["years"]:
            months.setdefault(year["year"], year["monthsObserved"])
            walk(year["titles"], year["year"], entity["codiceIpa"])
    result = []
    for year in sorted(years):
        entry = years[year]
        result.append({"year": year, "cents": entry["cents"], "entities": len(entry["entities"]), "monthsObserved": len(months[year])})
    return {
        "code": code,
        "label": spec["siope"]["label"],
        "entityType": "ASL",
        "byYear": result,
        "releaseId": data["releaseId"],
        "fileSha256": sha256_bytes(payload),
    }


# ── assemblaggio ─────────────────────────────────────────────────────────────

def build(spec: dict[str, Any], cache: Path, cig_dir: Path = DEFAULT_CIG_DIR, awards: Path = DEFAULT_AWARDS) -> dict[str, Any]:
    names = ipa_names(spec, cache)
    data = {
        "schemaVersion": 2,
        "datasetId": spec["datasetId"],
        "sources": {
            "consip": {key: spec["consip"][key] for key in ("owner", "landingUrl", "license", "licenseUrl", "acquiredAt")}
            | {"assets": {key: {k: asset[k] for k in ("url", "sha256", "lastModified")} for key, asset in spec["consip"]["assets"].items()}},
            "anac": {key: spec["anac"][key] for key in ("owner", "landingUrl", "license", "licenseUrl", "cohort")},
            "siope": {key: spec["siope"][key] for key in ("owner", "landingUrl", "license")},
            "ipa": {key: spec["ipa"][key] for key in ("url", "sha256", "acquiredAt", "license")},
            "ipaCategories": {key: spec["ia"]["ipaCategories"][key] for key in ("datasetUrl", "sha256", "acquiredAt", "license")},
            "cigDetailUrl": spec["ia"]["cigDetailUrl"],
        },
        "partialYear": spec["consip"]["partialYear"],
        "consip": {
            "families": [{key: family[key] for key in ("id", "label")} for family in spec["consip"]["families"]],
            "conventions": consip_conventions(spec, cache),
            "mepa": consip_mepa(spec, cache),
            "mepaCategories": spec["consip"]["mepaCategories"],
            "cloudServices": [{key: service[key] for key in ("id", "label")} for service in spec["consip"]["cloud"]["services"]],
            "cloud": consip_cloud(spec, cache),
        },
        "anac": anac_division(spec, names),
        "siope": siope_licences(spec),
        "ia": {
            "products": [{key: product[key] for key in ("id", "label")} for product in spec["ia"]["products"]] + [spec["ia"]["multiProduct"]],
            "buyerGroups": [{key: group[key] for key in ("id", "label")} for group in spec["ia"]["buyerGroups"]] + [spec["ia"]["unlistedBuyer"]],
            "classes": json.loads((ROOT / spec["ia"]["classification"]).read_text(encoding="utf-8"))["classes"],
            **anac_ia(spec, cache, cig_dir, awards),
        },
    }
    for year in data["consip"]["conventions"]:
        expected = spec["expected"]["conventionsMinCents"].get(str(year["year"]))
        if expected is not None and year["cents"] < expected:
            raise LicenceError(f"Consip {year['year']}: totale sotto la soglia attesa")
    return data


def serialize(data: dict[str, Any]) -> bytes:
    return (json.dumps(data, ensure_ascii=False, separators=(",", ":")) + "\n").encode("utf-8")


def fetch(spec: dict[str, Any], cache: Path) -> None:
    cache.mkdir(parents=True, exist_ok=True)
    targets = [(asset["url"], asset["file"]) for asset in spec["consip"]["assets"].values()] + [
        (spec["ipa"]["url"], spec["ipa"]["file"]),
        (spec["ia"]["ipaCategories"]["url"], spec["ia"]["ipaCategories"]["file"]),
    ]
    for url, name in targets:
        if (cache / name).exists():
            continue
        request = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
        with urllib.request.urlopen(request, timeout=180) as response:  # noqa: S310 - URL fissato nello spec
            (cache / name).write_bytes(response.read())


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--spec", type=Path, default=DEFAULT_SPEC)
    parser.add_argument("--cache", type=Path, default=DEFAULT_CACHE)
    parser.add_argument("--cig-dir", type=Path, default=DEFAULT_CIG_DIR, help="ZIP mensili ANAC CIG (spec anac-cig-2007-2025)")
    parser.add_argument("--awards", type=Path, default=DEFAULT_AWARDS, help="ZIP ANAC aggiudicazioni (spec anac-awardees)")
    parser.add_argument("--fetch", action="store_true")
    parser.add_argument("--write", action="store_true")
    parser.add_argument("--code-sha")
    args = parser.parse_args()
    spec = json.loads(args.spec.read_text(encoding="utf-8"))
    try:
        if args.fetch:
            fetch(spec, args.cache)
        data = build(spec, args.cache, args.cig_dir, args.awards)
    except (LicenceError, FileNotFoundError) as error:
        print(f"pa-licenze-software: {error}", file=sys.stderr)
        return 1
    payload = serialize(data)
    if args.write:
        if not args.code_sha or not re.fullmatch(r"[0-9a-f]{40}", args.code_sha):
            print("pa-licenze-software: --write richiede --code-sha di 40 caratteri", file=sys.stderr)
            return 1
        DEFAULT_OUTPUT.write_bytes(payload)
        receipt = {
            "schemaVersion": 1,
            "documentPath": DEFAULT_OUTPUT.relative_to(ROOT).as_posix(),
            "codeSha": args.code_sha,
            "sourceSha256": sha256_bytes(payload),
            "sourceBytes": len(payload),
            "consipYears": spec["consip"]["years"],
            "anacCohort": spec["anac"]["cohort"],
            "iaCohort": spec["ia"]["cohort"],
        }
        DEFAULT_RECEIPT.write_text(json.dumps(receipt, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"pa-licenze-software: payload {len(payload)} byte, sha256 {sha256_bytes(payload)}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
