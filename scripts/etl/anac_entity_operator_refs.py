#!/usr/bin/env python3
"""Crosswalk entity-local ANAC operator refs to national operator refs.

The per-entity procurement profiles number operators locally (op-NNNNNN,
sorted tax codes within one entity), while national operator pages use
op-NNNNNNNN (sorted tax codes across the national index).  The two
numberings cannot be joined from public data, so links from entity and
comune pages to an operator page need this crosswalk.

The script rebuilds the national tax-code ordering from the hash-pinned
aggiudicazioni/aggiudicatari snapshots, verifies it row by row against the
published national search index, then re-derives every entity's local
numbering from the same awardee rows and requires it to reproduce each
published award's operatorRefs exactly.  Any mismatch aborts the build: a
wrong link would send readers to the page of another company.

Operator tax codes live only in a temporary SQLite database.  The public
shards contain the entity Codice IPA and the two refs, nothing else.
"""

from __future__ import annotations

import argparse
import gzip
import hashlib
import importlib.util
import json
import os
import re
import shutil
import sqlite3
import sys
import tempfile
from datetime import datetime, timezone
from pathlib import Path
from typing import Callable, Iterable, Iterator, Mapping


ROOT = Path(__file__).resolve().parents[2]
DEFAULT_SPEC = ROOT / "scripts" / "etl" / "specs" / "anac-entity-operator-refs.source.json"
DEFAULT_OUTPUT = ROOT / "src" / "data" / "generated" / "anac-entity-operator-refs"
DEFAULT_PROFILES = ROOT / "src" / "data" / "generated" / "anac-entity-procurement-page"
DEFAULT_INDEX = ROOT / "src" / "data" / "generated" / "anac-operator-awards-index"
NATIONAL_PATH = ROOT / "scripts" / "etl" / "anac_operator_awards_index.py"
PUBLIC_SHARD_PATH = "src/data/generated/anac-entity-operator-refs/entities/{bucket}.jsonl.gz"

_NATIONAL_SPEC = importlib.util.spec_from_file_location("anac_operator_awards_index", NATIONAL_PATH)
if _NATIONAL_SPEC is None or _NATIONAL_SPEC.loader is None:  # pragma: no cover - import invariant
    raise RuntimeError("Impossibile caricare anac_operator_awards_index")
national = importlib.util.module_from_spec(_NATIONAL_SPEC)
sys.modules[_NATIONAL_SPEC.name] = national
_NATIONAL_SPEC.loader.exec_module(national)

LOCAL_REF_RE = re.compile(r"^op-[0-9]{6}$")
NATIONAL_REF_RE = re.compile(r"^op-[0-9]{8}$")
SHA256_RE = re.compile(r"^[a-f0-9]{64}$")
RECORD_KEYS = ("codiceIpa", "nationalRefs")
META_KEYS = (
    "schemaVersion", "dataset", "generatedAt", "sourceSpecSha256", "inputs",
    "contract", "privacy", "totals", "shards",
)
TOTAL_KEYS = ("entities", "operators", "distinctNationalRefs")
# Core identity fields must always match; the others are compared whenever
# the published search row carries them.
CORE_COMPARED = ("ref", "name", "awardCount")
EXTRA_COMPARED = ("attributedAwardCount", "attributedValue", "yearMin", "yearMax")
BUCKETS = tuple(f"{value:02x}" for value in range(256))


class ContractError(ValueError):
    """Raised when inputs or the published crosswalk violate the contract."""


def sha256_path(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as stream:
        for chunk in iter(lambda: stream.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def bucket_of(codice_ipa: str) -> str:
    return hashlib.sha256(codice_ipa.encode("utf-8")).hexdigest()[:2]


def canonical_line(value: Mapping[str, object]) -> bytes:
    return (json.dumps(value, ensure_ascii=False, sort_keys=True, separators=(",", ":")) + "\n").encode("utf-8")


def load_json(path: Path) -> dict[str, object]:
    try:
        value = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError) as exc:
        raise ContractError(f"JSON non leggibile: {path}") from exc
    if not isinstance(value, dict):
        raise ContractError(f"JSON non oggetto: {path}")
    return value


def load_spec(path: Path) -> tuple[dict[str, object], str]:
    specification = load_json(path)
    if specification.get("schemaVersion") != 1 or specification.get("dataset") != "anac-entity-operator-refs":
        raise ContractError("source spec inattesa")
    for key in ("profiles", "operatorIndex", "nationalSpec"):
        entry = specification.get(key)
        if not isinstance(entry, Mapping) or not SHA256_RE.fullmatch(str(entry.get("sha256", ""))):
            raise ContractError(f"source spec: pin {key} mancante")
    if not SHA256_RE.fullmatch(str(specification["operatorIndex"].get("searchSha256", ""))):  # type: ignore[union-attr]
        raise ContractError("source spec: pin search index mancante")
    for key in ("contract", "privacy"):
        if not isinstance(specification.get(key), Mapping):
            raise ContractError(f"source spec: {key} mancante")
    return specification, sha256_path(path)


def iter_shard(path: Path) -> Iterator[dict[str, object]]:
    with gzip.open(path, "rt", encoding="utf-8") as stream:
        for line_number, line in enumerate(stream, start=1):
            try:
                value = json.loads(line)
            except json.JSONDecodeError as exc:
                raise ContractError(f"{path.name}:{line_number} JSON non valido") from exc
            if not isinstance(value, dict):
                raise ContractError(f"{path.name}:{line_number} record non valido")
            yield value


def national_ref_map(
    sorted_tax_codes: Iterable[str],
    rebuilt_records: Iterable[Mapping[str, object]],
    published_rows: Iterable[Mapping[str, object]],
) -> dict[str, str]:
    """Pair the sorted national tax codes with the published national refs.

    ``rebuilt_records`` are produced from the same database in the same
    tax-code order, so a strict three-way zip proves that the n-th tax code is
    the operator published as the n-th search row.
    """
    refs: dict[str, str] = {}
    sentinel = object()
    tax_iter = iter(sorted_tax_codes)
    rebuilt_iter = iter(rebuilt_records)
    published_iter = iter(published_rows)
    index = 0
    while True:
        tax_code = next(tax_iter, sentinel)
        rebuilt = next(rebuilt_iter, sentinel)
        published = next(published_iter, sentinel)
        if tax_code is sentinel and rebuilt is sentinel and published is sentinel:
            return refs
        index += 1
        if tax_code is sentinel or rebuilt is sentinel or published is sentinel:
            raise ContractError(f"indice nazionale: numero di operatori diverso alla riga {index}")
        assert isinstance(rebuilt, Mapping) and isinstance(published, Mapping)
        for key in CORE_COMPARED:
            if rebuilt.get(key) != published.get(key):
                raise ContractError(f"indice nazionale: {key} diverso alla riga {index}")
        for key in EXTRA_COMPARED:
            if key in published and rebuilt.get(key) != published.get(key):
                raise ContractError(f"indice nazionale: {key} diverso alla riga {index}")
        ref = str(published["ref"])
        if not NATIONAL_REF_RE.fullmatch(ref) or ref != f"op-{index:08d}":
            raise ContractError(f"indice nazionale: ref fuori sequenza alla riga {index}")
        tax_code = str(tax_code)
        if tax_code in refs:
            raise ContractError(f"indice nazionale: codice fiscale ripetuto alla riga {index}")
        refs[tax_code] = ref


def entity_national_refs(
    record: Mapping[str, object],
    pair_tax_codes: Callable[[str, str], list[str]],
    national_refs: Mapping[str, str],
) -> dict[str, str]:
    """Re-derive the entity-local numbering and map it to national refs."""
    label = str(record.get("codiceIpa"))
    awards = record.get("awards")
    operators = record.get("operators")
    if not isinstance(awards, list) or not isinstance(operators, list):
        raise ContractError(f"{label}: profilo senza awards o operators")
    per_award: list[tuple[list[str], list[str]]] = []
    tax_codes: set[str] = set()
    for award in awards:
        if not isinstance(award, Mapping):
            raise ContractError(f"{label}: award non valido")
        codes = sorted(set(pair_tax_codes(str(award.get("cig")), str(award.get("awardId")))))
        published = award.get("operatorRefs")
        if not isinstance(published, list):
            raise ContractError(f"{label}: operatorRefs mancante")
        per_award.append((codes, [str(item) for item in published]))
        tax_codes.update(codes)
    ordered = sorted(tax_codes)
    local = {code: f"op-{index:06d}" for index, code in enumerate(ordered, start=1)}
    published_refs = {str(item.get("ref")) for item in operators if isinstance(item, Mapping)}
    if len(published_refs) != len(operators) or published_refs != set(local.values()):
        raise ContractError(f"{label}: operatori ricostruiti diversi dal profilo pubblicato")
    for codes, published in per_award:
        if [local[code] for code in codes] != published:
            raise ContractError(f"{label}: operatorRefs di un award non riconciliati")
    mapping: dict[str, str] = {}
    for code in ordered:
        ref = national_refs.get(code)
        if ref is None:
            raise ContractError(f"{label}: operatore assente dall'indice nazionale")
        mapping[local[code]] = ref
    return mapping


def validate_record(record: Mapping[str, object], expected_local_refs: set[str], label: str) -> int:
    if set(record) != set(RECORD_KEYS):
        raise ContractError(f"{label}: chiavi inattese")
    if not isinstance(record.get("codiceIpa"), str) or not record["codiceIpa"]:
        raise ContractError(f"{label}: Codice IPA mancante")
    refs = record.get("nationalRefs")
    if not isinstance(refs, Mapping) or not refs:
        raise ContractError(f"{label}: nationalRefs vuoto")
    for local, national_ref in refs.items():
        if not LOCAL_REF_RE.fullmatch(str(local)) or not isinstance(national_ref, str) or not NATIONAL_REF_RE.fullmatch(national_ref):
            raise ContractError(f"{label}: ref non valido")
    if set(refs) != expected_local_refs:
        raise ContractError(f"{label}: ref locali diversi dal profilo")
    if len(set(refs.values())) != len(refs):
        raise ContractError(f"{label}: ref nazionale ripetuto")
    return len(refs)


def verify_pins(specification: Mapping[str, object], profiles: Path, index: Path) -> dict[str, str]:
    observed = {
        "profilesMetaSha256": sha256_path(profiles / "meta.json"),
        "operatorIndexMetaSha256": sha256_path(index / "meta.json"),
        "operatorIndexSearchSha256": sha256_path(index / "search.jsonl.gz"),
        "nationalSpecSha256": sha256_path(national.DEFAULT_SPEC),
    }
    expected = {
        "profilesMetaSha256": specification["profiles"]["sha256"],  # type: ignore[index]
        "operatorIndexMetaSha256": specification["operatorIndex"]["sha256"],  # type: ignore[index]
        "operatorIndexSearchSha256": specification["operatorIndex"]["searchSha256"],  # type: ignore[index]
        "nationalSpecSha256": specification["nationalSpec"]["sha256"],  # type: ignore[index]
    }
    for key, value in expected.items():
        if observed[key] != value:
            raise ContractError(f"pin {key} non allineato")
    return observed


def iter_search_rows(path: Path) -> Iterator[dict[str, object]]:
    yield from iter_shard(path)


def build_national_database(
    connection: sqlite3.Connection, awards: Path, awardees: Path, *, fixture: bool,
) -> dict[str, object]:
    """Load the national relations exactly as anac_operator_awards_index does."""
    national_spec, _ = national.load_source_spec(national.DEFAULT_SPEC)
    parent, parent_sha = national.load_source_spec(national.PARENT_SPEC)
    if national_spec.get("parent") != {"path": "scripts/etl/specs/anac-awardees.source.json", "sha256": parent_sha}:
        raise ContractError("parent source lock non allineato")
    inputs = parent["inputs"]
    assert isinstance(inputs, Mapping)
    if fixture:
        awardees_member, awards_member = awardees.name, awards.name
        encoding_awardees = encoding_awards = "utf-8-sig"
    else:
        national.assert_locked_input(awardees, inputs["awardees"], "aggiudicatari")
        national.assert_locked_input(awards, inputs["awards"], "aggiudicazioni")
        awardees_member = str(inputs["awardees"]["member"]["name"])
        awards_member = str(inputs["awards"]["member"]["name"])
        encoding_awardees = str(inputs["awardees"]["encoding"])
        encoding_awards = str(inputs["awards"]["encoding"])
    observed = datetime.fromisoformat(str(national_spec["observedAt"]).replace("Z", "+00:00")).date()
    national.prepare_db(connection)
    print("anac entity operator refs: loading awards", file=sys.stderr, flush=True)
    national.load_awards(connection, awards, awards_member, encoding_awards, observed)
    print("anac entity operator refs: loading awardees", file=sys.stderr, flush=True)
    national.load_relations(connection, awardees, awardees_member, encoding_awardees)
    national.award_operator_counts(connection)
    return {
        "awardsArchiveSha256": inputs["awards"]["archiveSha256"] if not fixture else sha256_path(awards),
        "awardeesArchiveSha256": inputs["awardees"]["archiveSha256"] if not fixture else sha256_path(awardees),
    }


def generate(
    *, awards: Path, awardees: Path, output: Path, specification_path: Path = DEFAULT_SPEC,
    profiles: Path = DEFAULT_PROFILES, index: Path = DEFAULT_INDEX, fixture: bool = False,
    generated_at: str | None = None,
) -> dict[str, object]:
    specification, spec_sha = load_spec(specification_path)
    pins = verify_pins(specification, profiles, index)
    generated = generated_at or datetime.now(timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")
    output.parent.mkdir(parents=True, exist_ok=True)
    staging = Path(tempfile.mkdtemp(prefix=f".{output.name}.staging-", dir=output.parent))
    try:
        with tempfile.TemporaryDirectory(prefix="anac-entity-operator-refs-") as temporary:
            connection = sqlite3.connect(Path(temporary) / "national.sqlite")
            try:
                archive_pins = build_national_database(connection, awards, awardees, fixture=fixture)
                print("anac entity operator refs: verifying national numbering", file=sys.stderr, flush=True)
                tax_codes = [row[0] for row in connection.execute("SELECT DISTINCT cf FROM relations ORDER BY cf")]
                refs = national_ref_map(
                    tax_codes,
                    national.build_operator_records(connection, award_limit=0),
                    iter_search_rows(index / "search.jsonl.gz"),
                )
                del tax_codes

                def pair_tax_codes(cig: str, award_id: str) -> list[str]:
                    return [
                        row[0]
                        for row in connection.execute(
                            "SELECT cf FROM relations WHERE cig = ? AND award_id = ?", (cig, award_id),
                        )
                    ]

                print("anac entity operator refs: crosswalking entities", file=sys.stderr, flush=True)
                entities_dir = staging / "entities"
                entities_dir.mkdir()
                shards: list[dict[str, object]] = []
                totals = {"entities": 0, "operators": 0}
                distinct: set[str] = set()
                for bucket in BUCKETS:
                    path = entities_dir / f"{bucket}.jsonl.gz"
                    count = 0
                    with path.open("wb") as raw, gzip.GzipFile(filename="", mode="wb", fileobj=raw, mtime=0) as stream:
                        for record in iter_shard(profiles / "entities" / f"{bucket}.jsonl.gz"):
                            if not record.get("operators"):
                                entity_national_refs(record, pair_tax_codes, refs)
                                continue
                            mapping = entity_national_refs(record, pair_tax_codes, refs)
                            stream.write(canonical_line({"codiceIpa": record["codiceIpa"], "nationalRefs": mapping}))
                            count += 1
                            totals["operators"] += len(mapping)
                            distinct.update(mapping.values())
                    totals["entities"] += count
                    shards.append({
                        "id": bucket,
                        "path": PUBLIC_SHARD_PATH.format(bucket=bucket),
                        "bytes": path.stat().st_size,
                        "sha256": sha256_path(path),
                        "entities": count,
                    })
            finally:
                connection.close()
        meta: dict[str, object] = {
            "schemaVersion": 1,
            "dataset": "anac-entity-operator-refs",
            "generatedAt": generated,
            "sourceSpecSha256": spec_sha,
            "inputs": {**pins, **archive_pins},
            "contract": dict(specification["contract"]),  # type: ignore[arg-type]
            "privacy": dict(specification["privacy"]),  # type: ignore[arg-type]
            "totals": {**totals, "distinctNationalRefs": len(distinct)},
            "shards": shards,
        }
        (staging / "meta.json").write_text(
            json.dumps(meta, ensure_ascii=False, indent=2, sort_keys=True) + "\n", encoding="utf-8",
        )
        check_artifact(staging, specification_path, profiles=profiles, index=index)
        if output.exists():
            shutil.rmtree(output)
        os.replace(staging, output)
        return meta
    finally:
        if staging.exists():
            shutil.rmtree(staging)


def check_artifact(
    output: Path, specification_path: Path = DEFAULT_SPEC, *,
    profiles: Path = DEFAULT_PROFILES, index: Path = DEFAULT_INDEX,
) -> dict[str, object]:
    specification, spec_sha = load_spec(specification_path)
    meta = load_json(output / "meta.json")
    if set(meta) != set(META_KEYS):
        raise ContractError("meta: chiavi inattese")
    if meta.get("schemaVersion") != 1 or meta.get("dataset") != "anac-entity-operator-refs":
        raise ContractError("meta: dataset inatteso")
    if meta.get("sourceSpecSha256") != spec_sha:
        raise ContractError("meta: source spec hash diverso")
    if meta.get("contract") != specification["contract"] or meta.get("privacy") != specification["privacy"]:
        raise ContractError("meta: contratto diverso dal source spec")
    inputs = meta.get("inputs")
    pins = verify_pins(specification, profiles, index)
    if not isinstance(inputs, Mapping) or any(inputs.get(key) != value for key, value in pins.items()):
        raise ContractError("meta: input non allineati ai pin")
    profiles_meta = load_json(profiles / "meta.json")
    shards = meta.get("shards")
    if not isinstance(shards, list) or len(shards) != 256:
        raise ContractError("meta: servono 256 shard")
    totals = {"entities": 0, "operators": 0}
    distinct: set[str] = set()
    for bucket, entry in zip(BUCKETS, shards, strict=True):
        if not isinstance(entry, Mapping) or set(entry) != {"id", "path", "bytes", "sha256", "entities"}:
            raise ContractError(f"shard {bucket}: descrittore non valido")
        if entry.get("id") != bucket or entry.get("path") != PUBLIC_SHARD_PATH.format(bucket=bucket):
            raise ContractError(f"shard {bucket}: id o path inatteso")
        path = output / "entities" / f"{bucket}.jsonl.gz"
        if path.stat().st_size != entry.get("bytes") or sha256_path(path) != entry.get("sha256"):
            raise ContractError(f"shard {bucket}: integrita non valida")
        expected = {
            str(record["codiceIpa"]): {str(item["ref"]) for item in record.get("operators", [])}  # type: ignore[union-attr,index]
            for record in iter_shard(profiles / "entities" / f"{bucket}.jsonl.gz")
            if record.get("operators")
        }
        seen: set[str] = set()
        for line_number, record in enumerate(iter_shard(path), start=1):
            label = f"shard {bucket}:{line_number}"
            code = record.get("codiceIpa")
            if not isinstance(code, str) or bucket_of(code) != bucket or code in seen or code not in expected:
                raise ContractError(f"{label}: Codice IPA non valido")
            seen.add(code)
            totals["operators"] += validate_record(record, expected[code], label)
            distinct.update(record["nationalRefs"].values())  # type: ignore[union-attr]
        if seen != set(expected) or len(seen) != entry.get("entities"):
            raise ContractError(f"shard {bucket}: enti non riconciliati con i profili")
        totals["entities"] += len(seen)
    totals_meta = meta.get("totals")
    if totals_meta != {**totals, "distinctNationalRefs": len(distinct)}:
        raise ContractError("meta: totali non riconciliati")
    profile_totals = profiles_meta.get("totals")
    if not isinstance(profile_totals, Mapping) or profile_totals.get("operators") != totals["operators"]:
        raise ContractError("meta: operatori non riconciliati con i profili")
    return meta


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--awards", type=Path)
    parser.add_argument("--awardees", type=Path)
    parser.add_argument("--spec", type=Path, default=DEFAULT_SPEC)
    parser.add_argument("--profiles", type=Path, default=DEFAULT_PROFILES)
    parser.add_argument("--index", type=Path, default=DEFAULT_INDEX)
    parser.add_argument("--output", type=Path, default=DEFAULT_OUTPUT)
    parser.add_argument("--generated-at")
    parser.add_argument("--fixture", action="store_true")
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args(argv)
    try:
        if args.check:
            meta = check_artifact(args.output, args.spec, profiles=args.profiles, index=args.index)
        else:
            if not args.awards or not args.awardees:
                parser.error("senza --check servono --awards e --awardees")
            meta = generate(
                awards=args.awards, awardees=args.awardees, output=args.output,
                specification_path=args.spec, profiles=args.profiles, index=args.index,
                fixture=args.fixture, generated_at=args.generated_at,
            )
    except (ContractError, national.ContractError, OSError, sqlite3.Error) as exc:
        print(f"errore: {exc}", file=sys.stderr)
        return 1
    print(f"PASS {args.output} {json.dumps(meta['totals'], sort_keys=True)}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
