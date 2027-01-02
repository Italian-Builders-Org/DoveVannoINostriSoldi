#!/usr/bin/env python3
"""Carica i dati di DVNS Appalti 2025 nello schema privato dvns_appalti_2025 su Supabase.

Legge i file prodotti da dvns_appalti_2025_build.py e li invia a blocchi all'endpoint SQL
della Management API di Supabase. Le tabelle devono esistere già
(dvns_appalti_2025_schema.sql). Le righe già presenti restano invariate, quindi un
caricamento interrotto si può riprendere. Dopo i dati applica indici, RLS e permessi di
sola lettura. Le credenziali non vengono mai stampate.

Variabili d'ambiente obbligatorie: DVNS_SUPABASE_PROJECT_REF e SUPABASE_ACCESS_TOKEN.

Uso:
  python3 scripts/etl/dvns_appalti_2025_load.py --build-dir CARTELLA \
     --indexes-sql scripts/etl/dvns_appalti_2025_indexes_rls.sql
"""

from __future__ import annotations

import argparse
import concurrent.futures
import gzip
import json
import os
import re
import time
import urllib.error
import urllib.request
from pathlib import Path
from typing import Any

# Il riferimento entra nel percorso dell'URL: solo lettere minuscole e cifre.
PROJECT_REF_RE = re.compile(r"[a-z0-9]+")


def api_url() -> str:
    """Endpoint SQL del progetto indicato da DVNS_SUPABASE_PROJECT_REF. Nessun valore predefinito."""
    ref = os.environ.get("DVNS_SUPABASE_PROJECT_REF", "").strip()
    if not ref:
        raise SystemExit("Manca DVNS_SUPABASE_PROJECT_REF: imposta il riferimento del progetto Supabase di destinazione.")
    if not PROJECT_REF_RE.fullmatch(ref):
        raise SystemExit("DVNS_SUPABASE_PROJECT_REF non valido: serve solo il riferimento del progetto, senza URL né percorso.")
    return f"https://api.supabase.com/v1/projects/{ref}/database/query"


def sql_lit(v: Any) -> str:
    if v is None:
        return "NULL"
    if isinstance(v, bool):
        return "true" if v else "false"
    if isinstance(v, (int, float)):
        return str(v)
    s = str(v).replace("\x00", "").replace("'", "''")
    return f"'{s}'"


def run_sql(token: str, query: str, timeout: int = 180, retries: int = 10) -> Any:
    url = api_url()
    payload = json.dumps({"query": query}).encode("utf-8")
    for attempt in range(retries):
        req = urllib.request.Request(
            url,
            data=payload,
            headers={
                "Authorization": f"Bearer {token}",
                "Content-Type": "application/json",
                "User-Agent": "dvns-appalti-etl/1.0",
            },
            method="POST",
        )
        try:
            with urllib.request.urlopen(req, timeout=timeout) as resp:
                body = resp.read().decode("utf-8")
                return json.loads(body) if body else []
        except urllib.error.HTTPError as e:
            err_body = e.read().decode("utf-8", errors="replace")[:300]
            if e.code in (429, 500, 502, 503, 504) and attempt < retries - 1:
                time.sleep(min(3 * (attempt + 1), 30))
                continue
            raise RuntimeError(f"HTTP {e.code} on SQL call: {err_body}") from None
        except Exception as e:
            if attempt < retries - 1:
                time.sleep(min(3 * (attempt + 1), 30))
                continue
            raise RuntimeError(f"SQL request failed after {retries} attempts: {type(e).__name__}: {e}") from None


def load_table_jsonl_gz(
    token: str,
    path: Path,
    table: str,
    cols: list[str],
    batch_size: int = 2500,
    workers: int = 4,
) -> int:
    t0 = time.time()
    batches: list[str] = []
    cur: list[str] = []
    total_rows = 0

    col_list = ", ".join(cols)
    prefix = f"INSERT INTO dvns_appalti_2025.{table} ({col_list}) VALUES "
    suffix = " ON CONFLICT DO NOTHING;"

    def flush_batch(rows_sql: list[str]) -> str:
        return prefix + ",".join(rows_sql) + suffix

    with gzip.open(path, "rt", encoding="utf-8") as f:
        for line in f:
            obj = json.loads(line)
            vals = "(" + ",".join(sql_lit(obj.get(c)) for c in cols) + ")"
            cur.append(vals)
            total_rows += 1
            if len(cur) >= batch_size:
                batches.append(flush_batch(cur))
                cur = []
    if cur:
        batches.append(flush_batch(cur))

    existing = int(run_sql(token, f"SELECT count(*) AS n FROM dvns_appalti_2025.{table};")[0]["n"])
    if existing == total_rows:
        print(f"  [{table}] already loaded ({existing:,} rows), skipping.", flush=True)
        return total_rows
    print(f"  [{table}] {total_rows:,} rows (existing={existing:,}) -> {len(batches)} batches (workers={workers})", flush=True)

    done = 0
    with concurrent.futures.ThreadPoolExecutor(max_workers=workers) as ex:
        futs = [ex.submit(run_sql, token, q) for q in batches]
        for fut in concurrent.futures.as_completed(futs):
            fut.result()
            done += 1
            if done % 50 == 0 or done == len(batches):
                print(f"    [{table}] {done}/{len(batches)} batches ({time.time()-t0:.1f}s)", flush=True)

    return total_rows


def split_statements(sql: str) -> list[str]:
    """Divide il file degli indici in istruzioni singole, lasciando interi i blocchi DO $$ ... $$."""
    stmts: list[str] = []
    buf: list[str] = []
    in_dollar = False
    for line in sql.splitlines():
        s = line.strip()
        if not s or s.startswith("--"):
            continue
        buf.append(line)
        if s.count("$$") % 2 == 1:
            in_dollar = not in_dollar
        if not in_dollar and s.endswith(";"):
            stmts.append("\n".join(buf))
            buf = []
    return stmts


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--build-dir", required=True)
    ap.add_argument("--indexes-sql", required=True)
    ap.add_argument("--skip-data", action="store_true")
    ap.add_argument("--skip-indexes", action="store_true")
    args = ap.parse_args()

    api_url()
    token = os.environ.get("SUPABASE_ACCESS_TOKEN")
    if not token:
        raise SystemExit("Manca SUPABASE_ACCESS_TOKEN: imposta il token della Management API di Supabase.")

    build_dir = Path(args.build_dir)
    t_all = time.time()

    if not args.skip_data:
        # Small & medium tables first
        load_table_jsonl_gz(
            token, build_dir / "cpv_catalog.jsonl.gz", "cpv_catalog",
            ["cpv_code", "cpv_division", "cpv_label", "division_label"],
            batch_size=2500, workers=2,
        )
        load_table_jsonl_gz(
            token, build_dir / "authorities.jsonl.gz", "authorities",
            [
                "authority_id", "codice_ipa", "cf_ente", "name", "entity_type", "category_code",
                "istat_code", "comune", "provincia", "region",
                "cigs_count", "awarded_cigs_count", "awards_count",
                "total_lot_clean", "total_award_raw", "total_award_clean",
                "direct_awards_count", "direct_awards_clean", "distinct_suppliers_count",
                "top1_supplier_ref", "top1_share", "top3_share", "hhi", "anomaly_count",
            ],
            batch_size=2000, workers=4,
        )
        load_table_jsonl_gz(
            token, build_dir / "suppliers.jsonl.gz", "suppliers",
            [
                "supplier_ref", "name", "name_variants", "awards_count", "cigs_count",
                "single_op_awards_count", "shared_awards_count", "total_award_raw",
                "total_attributed_clean", "distinct_authorities_count", "top_cpv_division",
                "top_sector", "direct_awards_count", "direct_awards_clean", "anomaly_count",
            ],
            batch_size=3000, workers=4,
        )
        load_table_jsonl_gz(
            token, build_dir / "agg_breakdowns.jsonl.gz", "agg_breakdowns",
            [
                "dimension", "key", "label", "cigs_count", "awarded_cigs_count",
                "lot_clean", "award_raw", "award_clean", "award_clean_no_aq",
                "direct_cigs_count", "direct_award_clean", "anomaly_count",
            ],
            batch_size=500, workers=1,
        )
        load_table_jsonl_gz(
            token, build_dir / "agg_repeated_direct_awards.jsonl.gz", "agg_repeated_direct_awards",
            [
                "authority_id", "codice_ipa", "authority_name", "region",
                "supplier_ref", "supplier_name", "cpv_division", "cpv_division_label", "sector",
                "contracts_count", "total_clean", "avg_contract", "max_single",
                "band_35k_40k", "band_120k_140k", "band_135k_150k",
                "threshold_eur", "exceeds_single_threshold",
            ],
            batch_size=1500, workers=2,
        )
        load_table_jsonl_gz(
            token, build_dir / "agg_anomalies_summary.jsonl.gz", "agg_anomalies_summary",
            ["flag", "is_hard_exclusion", "contracts_count", "raw_award_sum"],
            batch_size=100, workers=1,
        )
        load_table_jsonl_gz(
            token, build_dir / "agg_single_bid_2025.jsonl.gz", "agg_single_bid_2025",
            ["indicatore", "periodo", "dimensione", "categoria", "sottocategoria", "valore", "unita", "fonte_id"],
            batch_size=500, workers=1,
        )

        # Load receipt into agg_national_kpis and metadata
        receipt = json.loads((build_dir / "receipt.json").read_text(encoding="utf-8"))
        for k, v in [
            ("national_kpis", receipt["nationalKpis"]),
            ("reconciliation", receipt["reconciliation"]),
            ("top_anomaly_examples", receipt["topAnomalyExamples"]),
        ]:
            q = (
                "INSERT INTO dvns_appalti_2025.agg_national_kpis (kpi_key, payload) VALUES ("
                + sql_lit(k) + ", " + sql_lit(json.dumps(v, ensure_ascii=False)) + "::jsonb) "
                "ON CONFLICT (kpi_key) DO UPDATE SET payload = EXCLUDED.payload, updated_at = now();"
            )
            run_sql(token, q)

        meta_q = (
            "INSERT INTO dvns_appalti_2025.metadata (key, payload) VALUES ('receipt', "
            + sql_lit(json.dumps(receipt, ensure_ascii=False)) + "::jsonb) "
            "ON CONFLICT (key) DO UPDATE SET payload = EXCLUDED.payload, updated_at = now();"
        )
        run_sql(token, meta_q)

        # Large tables: contracts (1.43M) and contract_winners (1.29M)
        load_table_jsonl_gz(
            token, build_dir / "contracts.jsonl.gz", "contracts",
            [
                "cig", "published_at", "pub_month", "object_text", "cpv_code", "cpv_division",
                "sector", "procedure_raw", "procedure_class", "realization_raw",
                "is_accordo_quadro", "is_derived_from_aq", "is_pnrr", "state",
                "authority_id", "codice_ipa", "region", "lot_amount_raw", "lot_amount_clean",
                "has_award", "award_id", "awarded_at", "award_count",
                "award_amount_raw", "award_amount_clean", "attribution",
                "winner_count", "is_rti_or_group", "primary_supplier_ref",
                "is_amount_clean", "amount_anomaly_flag", "amount_anomaly_reason",
            ],
            batch_size=2500, workers=4,
        )
        load_table_jsonl_gz(
            token, build_dir / "contract_winners.jsonl.gz", "contract_winners",
            ["cig", "award_id", "supplier_ref", "is_shared", "award_amount_raw", "attributed_amount_clean"],
            batch_size=5000, workers=2,
        )

    if not args.skip_indexes:
        print(f"[{time.time()-t_all:.1f}s] Creating indexes, RLS & ANALYZE...", flush=True)
        stmts = split_statements(Path(args.indexes_sql).read_text(encoding="utf-8"))
        for i, st in enumerate(stmts, 1):
            t1 = time.time()
            run_sql(token, st, timeout=300)
            label = st.splitlines()[0][:80]
            print(f"  [{i}/{len(stmts)}] {time.time()-t1:.1f}s - {label}", flush=True)

    print(f"[{time.time()-t_all:.1f}s] ALL LOAD + INDEX STEPS COMPLETE!", flush=True)


if __name__ == "__main__":
    main()
