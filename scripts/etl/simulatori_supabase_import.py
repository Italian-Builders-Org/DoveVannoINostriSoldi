#!/usr/bin/env python3
"""Import the built simulatori-superbollo JSON into dvns_simulatori (private schema).

Reads src/data/generated/simulatori-superbollo.json and DVNS_DATABASE_URL from
--env-file. Transactional upsert; --dry-run rolls back. No network except the DB.
Do not run against production without explicit approval.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import sys
from pathlib import Path
from typing import Any

from supabase_corpus_bulk import load_database_url

ROOT = Path(__file__).resolve().parents[2]
DEFAULT_JSON = ROOT / "src/data/generated/simulatori-superbollo.json"
MISURA_ID = "superbollo"


class DryRunRollback(Exception):
    """Raised to roll back a --dry-run transaction."""


def payload_digest(payload: bytes) -> str:
    return hashlib.sha256(payload).hexdigest()


def db_affidabilita(value: str | None) -> str | None:
    if value is None:
        return None
    if value == "di parte":
        return "di_parte"
    return value


def load_snapshot(path: Path) -> tuple[dict[str, Any], bytes]:
    payload = path.read_bytes()
    data = json.loads(payload.decode("utf-8"))
    if data.get("schemaVersion") != 1:
        raise ValueError("schemaVersion inatteso")
    if data.get("datasetId") != "simulatori-superbollo":
        raise ValueError("datasetId inatteso")
    if not data.get("misure"):
        raise ValueError("misure mancanti")
    return data, payload


def upsert_fonti(conn, fonti: list[dict[str, Any]]) -> int:
    sql = """
        INSERT INTO dvns_simulatori.fonti (
          id, titolo, editore, anno, url, tipo, affidabilita, dato_chiave, nota
        ) VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s)
        ON CONFLICT (id) DO UPDATE SET
          titolo = EXCLUDED.titolo,
          editore = EXCLUDED.editore,
          anno = EXCLUDED.anno,
          url = EXCLUDED.url,
          tipo = EXCLUDED.tipo,
          affidabilita = EXCLUDED.affidabilita,
          dato_chiave = EXCLUDED.dato_chiave,
          nota = EXCLUDED.nota
    """
    for row in fonti:
        conn.execute(
            sql,
            (
                row["id"],
                row["titolo"],
                row.get("editore"),
                row.get("anno"),
                row["url"],
                row.get("tipo"),
                db_affidabilita(row.get("affidabilita")),
                row.get("datoChiave"),
                row.get("nota"),
            ),
        )
    return len(fonti)


def upsert_misure(conn, misure: list[dict[str, Any]]) -> int:
    sql = """
        INSERT INTO dvns_simulatori.misure (
          id, titolo, descrizione, stato, norma_attuale, riferimento_url
        ) VALUES (%s,%s,%s,%s,%s,%s)
        ON CONFLICT (id) DO UPDATE SET
          titolo = EXCLUDED.titolo,
          descrizione = EXCLUDED.descrizione,
          stato = EXCLUDED.stato,
          norma_attuale = EXCLUDED.norma_attuale,
          riferimento_url = EXCLUDED.riferimento_url
    """
    for row in misure:
        conn.execute(
            sql,
            (
                row["id"],
                row["titolo"],
                row.get("descrizione"),
                row["stato"],
                row.get("normaAttuale"),
                row.get("riferimentoUrl"),
            ),
        )
    return len(misure)


def upsert_parametri(conn, parametri: list[dict[str, Any]]) -> int:
    sql = """
        INSERT INTO dvns_simulatori.parametri (
          misura_id, chiave, etichetta, unita, valore_default, valore_min, valore_max,
          passo, natura, fonte_id, nota
        ) VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s)
        ON CONFLICT (misura_id, chiave) DO UPDATE SET
          etichetta = EXCLUDED.etichetta,
          unita = EXCLUDED.unita,
          valore_default = EXCLUDED.valore_default,
          valore_min = EXCLUDED.valore_min,
          valore_max = EXCLUDED.valore_max,
          passo = EXCLUDED.passo,
          natura = EXCLUDED.natura,
          fonte_id = EXCLUDED.fonte_id,
          nota = EXCLUDED.nota
    """
    for row in parametri:
        natura = row["natura"]
        fonte_id = row.get("fonteId")
        if natura != "ipotesi" and not fonte_id:
            raise ValueError(f"parametro {row['chiave']}: fonte obbligatoria")
        conn.execute(
            sql,
            (
                row["misuraId"],
                row["chiave"],
                row["etichetta"],
                row.get("unita"),
                row.get("valoreDefault"),
                row.get("valoreMin"),
                row.get("valoreMax"),
                row.get("passo"),
                natura,
                fonte_id,
                row.get("nota"),
            ),
        )
    return len(parametri)


def upsert_serie(conn, serie: list[dict[str, Any]]) -> int:
    sql = """
        INSERT INTO dvns_simulatori.serie (
          misura_id, metrica, anno, perimetro, valore, unita, natura, fonte_id, nota
        ) VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s)
        ON CONFLICT (misura_id, metrica, anno, perimetro) DO UPDATE SET
          valore = EXCLUDED.valore,
          unita = EXCLUDED.unita,
          natura = EXCLUDED.natura,
          fonte_id = EXCLUDED.fonte_id,
          nota = EXCLUDED.nota
    """
    seen: set[tuple[str, int, str]] = set()
    for row in serie:
        key = (row["metrica"], row["anno"], row["perimetro"])
        if key in seen:
            raise ValueError(f"serie duplicate: {key}")
        seen.add(key)
        conn.execute(
            sql,
            (
                row["misuraId"],
                row["metrica"],
                row["anno"],
                row["perimetro"],
                row["valore"],
                row["unita"],
                row["natura"],
                row["fonteId"],
                row.get("nota"),
            ),
        )
    return len(serie)


def upsert_scenari(conn, scenari: list[dict[str, Any]]) -> int:
    from psycopg.types.json import Jsonb

    if not scenari:
        return 0
    sql = """
        INSERT INTO dvns_simulatori.scenari (
          id, misura_id, titolo, descrizione, parametri, risultati
        ) VALUES (%s,%s,%s,%s,%s,%s)
        ON CONFLICT (id) DO UPDATE SET
          titolo = EXCLUDED.titolo,
          descrizione = EXCLUDED.descrizione,
          parametri = EXCLUDED.parametri,
          risultati = EXCLUDED.risultati
    """
    for row in scenari:
        conn.execute(
            sql,
            (
                row["id"],
                row.get("misuraId", MISURA_ID),
                row["titolo"],
                row.get("descrizione"),
                Jsonb(row["parametri"]),
                Jsonb(row["risultati"]) if row.get("risultati") is not None else None,
            ),
        )
    return len(scenari)


def write_import_receipt(
    conn,
    version: str,
    payload: bytes,
    fonti_count: int,
    parametri_count: int,
    serie_count: int,
    scenari_count: int,
) -> None:
    digest = payload_digest(payload)
    conn.execute(
        """
        INSERT INTO dvns_simulatori.import_receipts (
          misura_id, version, payload_sha256, payload_bytes,
          fonti_count, parametri_count, serie_count, scenari_count
        ) VALUES (%s,%s,%s,%s,%s,%s,%s,%s)
        ON CONFLICT (misura_id, version) DO UPDATE SET
          payload_sha256 = EXCLUDED.payload_sha256,
          payload_bytes = EXCLUDED.payload_bytes,
          fonti_count = EXCLUDED.fonti_count,
          parametri_count = EXCLUDED.parametri_count,
          serie_count = EXCLUDED.serie_count,
          scenari_count = EXCLUDED.scenari_count,
          imported_at = now()
        """,
        (
            MISURA_ID,
            version,
            digest,
            len(payload),
            fonti_count,
            parametri_count,
            serie_count,
            scenari_count,
        ),
    )


def import_payload(conn, data: dict[str, Any], payload: bytes, dry_run: bool) -> dict[str, Any]:
    scenari = data.get("scenari") or []
    with conn.transaction():
        counts = {
            "fonti": upsert_fonti(conn, data["fonti"]),
            "misure": upsert_misure(conn, data["misure"]),
            "parametri": upsert_parametri(conn, data["parametri"]),
            "serie": upsert_serie(conn, data["serie"]),
            "scenari": upsert_scenari(conn, scenari),
        }
        write_import_receipt(
            conn,
            data["version"],
            payload,
            counts["fonti"],
            counts["parametri"],
            counts["serie"],
            counts["scenari"],
        )
        if dry_run:
            raise DryRunRollback()
    return counts


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--json", type=Path, default=DEFAULT_JSON)
    parser.add_argument("--env-file", type=Path, required=True)
    parser.add_argument("--dry-run", action="store_true")
    args = parser.parse_args()

    try:
        data, payload = load_snapshot(args.json)
    except (OSError, json.JSONDecodeError, ValueError) as error:
        print(f"simulatori-import: {error}", file=sys.stderr)
        return 1

    try:
        uri = load_database_url(args.env_file)
    except ValueError as error:
        print(f"simulatori-import: {error}", file=sys.stderr)
        return 1

    import psycopg

    try:
        with psycopg.connect(
            uri,
            connect_timeout=15,
            application_name="dvns-simulatori-import",
            autocommit=True,
            prepare_threshold=None,
        ) as conn:
            if (
                conn.execute(
                    "SELECT current_setting('default_transaction_read_only')"
                ).fetchone()[0]
                == "on"
            ):
                raise ValueError("database in sola lettura")
            conn.execute("SET statement_timeout = '120s'")
            conn.execute("SET lock_timeout = '5s'")
            try:
                counts = import_payload(conn, data, payload, args.dry_run)
            except DryRunRollback:
                print(
                    json.dumps(
                        {
                            "event": "dry_run",
                            "version": data["version"],
                            "payload_sha256": payload_digest(payload),
                            "counts": {
                                "fonti": len(data["fonti"]),
                                "parametri": len(data["parametri"]),
                                "serie": len(data["serie"]),
                                "scenari": len(data.get("scenari") or []),
                            },
                        },
                        ensure_ascii=False,
                    ),
                    flush=True,
                )
                return 0
    except Exception as error:
        reason = str(error) if isinstance(error, (ValueError, DryRunRollback)) else type(error).__name__
        print(f"simulatori-import: {reason}", file=sys.stderr)
        return 2

    print(
        json.dumps(
            {
                "event": "imported",
                "version": data["version"],
                "payload_sha256": payload_digest(payload),
                "counts": counts,
            },
            ensure_ascii=False,
        ),
        flush=True,
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())