#!/usr/bin/env python3
"""
DVNS Appalti Pilota 2025 - ETL deterministico di costruzione dataset per-CIG,
vincitori, fornitori, stazioni appaltanti e aggregati precalcolati.

Fonti:
- ANAC Open Data BDNCP (CC BY-SA 4.0) via snapshot DVNS verificati:
  - anac-entity-procurement-page (23.737 enti IPA, 1.286.338 procedure 2025, 1.138.803 aggiudicazioni)
  - anac-operator-history (478.418 operatori, storico 2007-2025, aggiudicazioni 15/01/2026, aggiudicatari 23/01/2026)
  - anac-procurement-cpv (CPV per le procedure IPA 2025)
  - anac-entity-operator-refs (mapping ref locale ente -> op-######## nazionale)
  - anac-entity-procurement-coverage.json (benchmark di riconciliazione ANAC 2025)
- Indice PA (AgID, CC BY 4.0): anagrafica amministrazioni pubbliche per Codice_IPA
- ISTAT (CC BY 4.0): anagrafica comuni/province/regioni (via dvns_mappa_comuni.comuni)
- dvns_appalti_concorrenza (ANAC/TED 2025, cutoff 31/10/2026): indicatori offerta unica 2025

Privacy:
- Nessun codice fiscale di persone fisiche o ditte individuali viene mai letto o esportato.
- I fornitori sono identificati esclusivamente dal codice opaco DVNS (op-########) e dalla denominazione pubblica.

Uso:
  python3 scripts/etl/dvns_appalti_2025_build.py --data-dir src/data/generated \
     --ipa-tsv ipa_amministrazioni.tsv --istat-json istat_comuni.json \
     --single-bid-json single_bid_2025.json --out-dir CARTELLA

istat_comuni.json è una lista di oggetti con istat, nome, provincia e regione;
single_bid_2025.json è una lista di righe con le colonne di agg_single_bid_2025.
"""

from __future__ import annotations

import argparse
import csv
import glob
import gzip
import hashlib
import html
import io
import json
import math
import re
import time
from collections import Counter, defaultdict
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

PNRR_RE = re.compile(r"\bP\.?\s*N\.?\s*R\.?\s*R\.?\b|NEXT\s*GENERATION\s*EU|\bNGEU\b", re.IGNORECASE)
WS_RE = re.compile(r"\s+")

CPV_DIVISION_LABELS = {
    "03": "Prodotti agricoli, pesca, silvicoltura",
    "09": "Prodotti petroliferi, combustibili, elettricita",
    "14": "Prodotti minerari e metalli di base",
    "15": "Prodotti alimentari, bevande, tabacco",
    "16": "Macchinari agricoli",
    "18": "Indumenti, calzature, articoli da viaggio",
    "19": "Cuoio, tessuti, plastica e gomma",
    "22": "Stampati e prodotti affini",
    "24": "Prodotti chimici",
    "30": "Macchine per ufficio e informatica",
    "31": "Macchine e apparecchiature elettriche",
    "32": "Apparecchiature radio, TV e telecomunicazioni",
    "33": "Apparecchiature mediche e prodotti farmaceutici",
    "34": "Attrezzature di trasporto e veicoli",
    "35": "Attrezzature di sicurezza, difesa e antincendio",
    "37": "Strumenti musicali, articoli sportivi, giochi",
    "38": "Attrezzature da laboratorio, ottiche e precisione",
    "39": "Mobili, arredamento, elettrodomestici, pulizia",
    "41": "Acqua raccolta e depurata",
    "42": "Macchinari industriali",
    "43": "Macchine per miniere, cave e costruzione",
    "44": "Strutture e materiali da costruzione",
    "45": "Lavori di costruzione",
    "48": "Pacchetti software e sistemi di informazione",
    "50": "Servizi di riparazione e manutenzione",
    "51": "Servizi di installazione",
    "55": "Servizi alberghieri, ristorazione e commercio",
    "60": "Servizi di trasporto",
    "63": "Servizi di supporto ai trasporti e agenzie viaggio",
    "64": "Servizi postali e di telecomunicazione",
    "65": "Servizi pubblici (acqua, gas, elettricita)",
    "66": "Servizi finanziari e assicurativi",
    "70": "Servizi immobiliari",
    "71": "Servizi architettonici, ingegneria, ispezione",
    "72": "Servizi IT: consulenza, software, internet",
    "73": "Servizi di ricerca e sviluppo",
    "75": "Servizi di pubblica amministrazione e difesa",
    "76": "Servizi connessi all'industria petrolifera e gas",
    "77": "Servizi agricoli, forestali, orticoli, verde",
    "79": "Servizi alle imprese: legali, consulenza, marketing",
    "80": "Servizi di istruzione e formazione",
    "85": "Servizi sanitari e di assistenza sociale",
    "90": "Servizi fognari, rifiuti, pulizia e ambiente",
    "92": "Servizi ricreativi, culturali e sportivi",
    "98": "Altri servizi comunitari, sociali e personali",
}


def clean_str(val: Any, max_len: int | None = None) -> str | None:
    if val is None:
        return None
    s = html.unescape(str(val))
    s = WS_RE.sub(" ", s).strip()
    if not s:
        return None
    if max_len is not None and len(s) > max_len:
        s = s[:max_len].rstrip()
    return s


def parse_amount(val: Any) -> float | None:
    if val is None or val == "":
        return None
    try:
        v = float(val)
        if math.isnan(v) or math.isinf(v):
            return None
        return round(v, 2)
    except (ValueError, TypeError):
        return None


def normalize_procedure_class(proc_raw: str | None, real_raw: str | None) -> str:
    p = (proc_raw or "").upper().strip()
    r = (real_raw or "").upper().strip()
    if not p and not r:
        return "non_disponibile"
    if "IN HOUSE" in p:
        return "affidamento_diretto_in_house"
    if "ADESIONE AD ACCORDO QUADRO" in p or "DISCENDENTE DA ACCORDO QUADRO" in r:
        return "adesione_aq"
    if p.startswith("AFFIDAMENTO DIRETTO"):
        return "affidamento_diretto"
    if "PROCEDURA APERTA" in p:
        return "procedura_aperta"
    if "PROCEDURA NEGOZIATA" in p:
        return "procedura_negoziata"
    if "PROCEDURA RISTRETTA" in p:
        return "procedura_ristretta"
    if p:
        return "altra_procedura"
    return "non_disponibile"


def detect_amount_anomaly(
    award_amt: float | None,
    award_status: str | None,
    lot_amt: float | None,
    procedure_class: str,
    sector: str | None,
    is_aq: bool,
    is_derived: bool,
    real_raw: str | None,
) -> tuple[float | None, bool, str | None, str | None]:
    """
    Return (award_amount_clean, is_amount_clean, flag, reason).
    Hard anomalies set award_amount_clean = None and is_amount_clean = False.
    Soft warnings keep award_amount_clean = award_amt and is_amount_clean = True.
    """
    if award_amt is None:
        return None, True, None, None

    st = (award_status or "").lower()
    if award_amt < 0 or st in ("invalid", "negative", "conflicting"):
        return None, False, "negative_or_invalid", f"Importo negativo o stato non valido ({award_status})"

    # 1. Extreme award / lot ratio (>10x on amounts >= 100k)
    if lot_amt is not None and lot_amt > 0 and award_amt >= 100_000 and award_amt > 10.0 * lot_amt:
        ratio = award_amt / lot_amt
        return (
            None,
            False,
            "award_lot_ratio_gt_10x",
            f"Importo aggiudicato {ratio:,.1f}x superiore all'importo del lotto ({lot_amt:,.2f} EUR)",
        )

    # 2. Pure direct award > 10M EUR (>66x the d.lgs. 36/2023 cap)
    if procedure_class == "affidamento_diretto" and not is_aq and not is_derived and award_amt > 10_000_000:
        return (
            None,
            False,
            "extreme_direct_award_gt_10m",
            "Affidamento diretto puro oltre 10 milioni EUR (soglia d.lgs. 36/2023: 140k/150k EUR)",
        )

    # 3. Derived contract from AQ >= 500M EUR (typically parent Consip ceiling mistakenly entered)
    if is_derived and award_amt >= 500_000_000:
        return (
            None,
            False,
            "extreme_derived_aq_gt_500m",
            "Contratto discendente da accordo quadro >= 500 milioni EUR (probabile massimale nazionale inserito sul singolo ordine)",
        )

    # 4. Single contract >= 1B EUR
    real_u = (real_raw or "").upper()
    is_concession_or_inhouse = (
        procedure_class == "affidamento_diretto_in_house"
        or "CONCESSIONE" in real_u
        or "FINANZA DI PROGETTO" in real_u
    )
    if award_amt >= 1_000_000_000:
        if is_concession_or_inhouse or is_aq:
            return (
                award_amt,
                True,
                "large_in_house_or_concession_gt_1b",
                "Concessione, in-house o accordo quadro >= 1 miliardo EUR (plausibile ma da leggere nel perimetro pluriennale)",
            )
        return (
            None,
            False,
            "extreme_single_contract_gt_1b",
            "Contratto singolo non in-house/concessione >= 1 miliardo EUR (probabile errore di digitazione)",
        )

    # 5. Soft warnings (kept in clean totals, flagged for transparency)
    if procedure_class == "affidamento_diretto" and not is_aq and not is_derived:
        cap = 150_000 if (sector or "").upper() == "LAVORI" else 140_000
        if award_amt > cap:
            return (
                award_amt,
                True,
                "direct_above_threshold",
                f"Affidamento diretto sopra la soglia ordinaria d.lgs. 36/2023 ({cap:,} EUR)",
            )

    if lot_amt is not None and lot_amt >= 1_000 and award_amt > 2.0 * lot_amt:
        ratio = award_amt / lot_amt
        return (
            award_amt,
            True,
            "award_lot_ratio_2x_10x",
            f"Importo aggiudicato {ratio:,.1f}x superiore all'importo del lotto",
        )

    return award_amt, True, None, None


def clean_lot_amount(
    lot_amt: float | None,
    lot_status: str | None,
    procedure_class: str,
    is_aq: bool,
    is_derived: bool,
    real_raw: str | None,
) -> float | None:
    if lot_amt is None:
        return None
    if lot_amt < 0 or (lot_status or "").lower() in ("invalid", "negative", "conflicting"):
        return None
    if procedure_class == "affidamento_diretto" and not is_aq and not is_derived and lot_amt > 10_000_000:
        return None
    if is_derived and lot_amt >= 500_000_000:
        return None
    real_u = (real_raw or "").upper()
    is_concession_or_inhouse = (
        procedure_class == "affidamento_diretto_in_house"
        or "CONCESSIONE" in real_u
        or "FINANZA DI PROGETTO" in real_u
    )
    if lot_amt >= 1_000_000_000 and not (is_concession_or_inhouse or is_aq):
        return None
    return lot_amt


def compute_concentration(supplier_totals: dict[str, float]) -> tuple[str | None, float | None, float | None, float | None]:
    """Compute (top1_ref, top1_share, top3_share, hhi) on positive clean supplier sums."""
    pos = [(ref, amt) for ref, amt in supplier_totals.items() if amt > 0]
    if not pos:
        return None, None, None, None
    total = sum(amt for _, amt in pos)
    if total <= 0:
        return None, None, None, None
    pos.sort(key=lambda x: (-x[1], x[0]))
    shares = [amt / total for _, amt in pos]
    top1_ref = pos[0][0]
    top1_share = round(shares[0], 4)
    top3_share = round(sum(shares[:3]), 4)
    hhi = round(sum(s * s for s in shares), 6)
    return top1_ref, top1_share, top3_share, hhi


def sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def write_jsonl_gz(path: Path, rows_iter) -> tuple[int, str, int]:
    count = 0
    with gzip.GzipFile(path, "wb", mtime=0) as gz, io.TextIOWrapper(gz, encoding="utf-8") as f:
        for row in rows_iter:
            f.write(json.dumps(row, ensure_ascii=False, separators=(",", ":")) + "\n")
            count += 1
    return count, sha256_file(path), path.stat().st_size


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--data-dir", required=True, help="Path to repo src/data/generated")
    ap.add_argument("--ipa-tsv", required=True, help="Path to ipa_amministrazioni.tsv")
    ap.add_argument("--istat-json", required=True, help="Path to istat_comuni.json")
    ap.add_argument("--single-bid-json", required=True, help="Path to single_bid_2025.json")
    ap.add_argument("--out-dir", required=True, help="Output build directory")
    args = ap.parse_args()

    t0 = time.time()
    data_dir = Path(args.data_dir)
    out_dir = Path(args.out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)

    # 1. Load ISTAT comuni
    with open(args.istat_json, encoding="utf-8") as f:
        istat_rows = json.load(f)
    istat_by_code = {str(r["istat"]).zfill(6): r for r in istat_rows}
    print(f"[{time.time()-t0:.1f}s] Loaded {len(istat_by_code):,} ISTAT municipalities", flush=True)

    # 2. Load IPA amministrazioni
    ipa_meta: dict[str, dict[str, Any]] = {}
    with open(args.ipa_tsv, encoding="utf-8", errors="replace") as f:
        for row in csv.DictReader(f, delimiter="\t"):
            code = (row.get("Codice_IPA") or "").strip()
            if not code:
                continue
            istat_c = (row.get("Codice_comune_ISTAT") or "").strip().zfill(6) if (row.get("Codice_comune_ISTAT") or "").strip() else None
            geo = istat_by_code.get(istat_c) if istat_c else None
            ipa_meta[code] = {
                "codice_ipa": code,
                "name": clean_str(row.get("Denominazione_ente"), 200),
                "cf_ente": clean_str(row.get("Codice_fiscale_ente"), 32),
                "entity_type": clean_str(row.get("Tipologia"), 120),
                "category_code": clean_str(row.get("Codice_Categoria"), 32),
                "istat_code": istat_c if geo else None,
                "comune": geo["nome"] if geo else None,
                "provincia": geo["provincia"] if geo else None,
                "region": geo["regione"] if geo else None,
            }
    print(f"[{time.time()-t0:.1f}s] Loaded {len(ipa_meta):,} IPA entities", flush=True)

    # 3. Load anac-procurement-cpv for all IPA 2025 procedures
    cpv_by_cig: dict[str, tuple[str | None, str | None]] = {}
    cpv_catalog: dict[str, str] = {}
    for p in sorted(glob.glob(str(data_dir / "anac-procurement-cpv" / "*.jsonl.gz"))):
        with gzip.open(p, "rt", encoding="utf-8") as f:
            for line in f:
                rec = json.loads(line)
                for pr in rec.get("procedures", []):
                    code = clean_str(pr.get("rawCode"), 20)
                    desc = clean_str(pr.get("description"), 200)
                    if code:
                        cpv_by_cig[pr["cig"]] = (code, desc)
                        if desc and code not in cpv_catalog:
                            cpv_catalog[code] = desc
    print(f"[{time.time()-t0:.1f}s] Loaded CPV for {len(cpv_by_cig):,} IPA CIGs ({len(cpv_catalog):,} distinct codes)", flush=True)

    # 4. Load anac-entity-operator-refs (local op ref -> global op-########)
    ent_op_refs: dict[str, dict[str, str]] = {}
    for p in sorted(glob.glob(str(data_dir / "anac-entity-operator-refs" / "entities" / "*.jsonl.gz"))):
        with gzip.open(p, "rt", encoding="utf-8") as f:
            for line in f:
                rec = json.loads(line)
                ent_op_refs[rec["codiceIpa"]] = rec.get("nationalRefs") or {}

    # 5. Load anac-entity-procurement-page (all 23,737 IPA entities, 1,286,338 procedures, 1,138,803 awards)
    # Build initial contracts dict keyed by cig
    contracts: dict[str, dict[str, Any]] = {}
    authorities: dict[str, dict[str, Any]] = {}  # authority_id -> metadata

    ent_award_extra: dict[tuple[str, str], dict[str, Any]] = {}  # (cig, award_id) from entity page

    for p in sorted(glob.glob(str(data_dir / "anac-entity-procurement-page" / "entities" / "*.jsonl.gz"))):
        with gzip.open(p, "rt", encoding="utf-8") as f:
            for line in f:
                rec = json.loads(line)
                ipa = rec["codiceIpa"]
                auth_id = f"ipa:{ipa}"
                im = ipa_meta.get(ipa)
                authorities[auth_id] = {
                    "authority_id": auth_id,
                    "codice_ipa": ipa,
                    "cf_ente": rec.get("codiceFiscaleEnte") or (im["cf_ente"] if im else None),
                    "name": im["name"] if im else None,
                    "entity_type": im["entity_type"] if im else None,
                    "category_code": im["category_code"] if im else None,
                    "istat_code": im["istat_code"] if im else None,
                    "comune": im["comune"] if im else None,
                    "provincia": im["provincia"] if im else None,
                    "region": im["region"] if im else None,
                }
                reg = im["region"] if im else None
                for pr in rec.get("procedures", []):
                    cig = pr["cig"]
                    pub_at = pr.get("publishedAt")
                    pub_month = int(pub_at[5:7]) if pub_at and len(pub_at) >= 7 and pub_at[5:7].isdigit() else None
                    cpv_c, _ = cpv_by_cig.get(cig, (None, None))
                    contracts[cig] = {
                        "cig": cig,
                        "published_at": pub_at,
                        "pub_month": pub_month,
                        "object_text": None,
                        "cpv_code": cpv_c,
                        "cpv_division": cpv_c[:2] if cpv_c and len(cpv_c) >= 2 and cpv_c[:2].isdigit() else None,
                        "sector": None,
                        "procedure_raw": None,
                        "procedure_class": "non_disponibile",
                        "realization_raw": None,
                        "is_accordo_quadro": False,
                        "is_derived_from_aq": False,
                        "is_pnrr": False,
                        "state": None,
                        "authority_id": auth_id,
                        "codice_ipa": ipa,
                        "region": reg,
                        "lot_amount_raw": None,
                        "lot_amount_status": None,
                        "has_award": False,
                        "award_id": None,
                        "awarded_at": None,
                        "award_count": 0,
                        "award_amount_raw": None,
                        "award_amount_status": None,
                        "attribution": None,
                        "winner_count": 0,
                        "is_rti_or_group": False,
                        "primary_supplier_ref": None,
                        "_awards_seen": set(),
                    }
                for aw in rec.get("awards", []):
                    cig = aw["cig"]
                    aid = str(aw["awardId"])
                    ent_award_extra[(cig, aid)] = {
                        "amount": parse_amount(aw.get("amount")),
                        "amountStatus": aw.get("amountStatus"),
                        "attribution": aw.get("attribution"),
                        "awardedAt": aw.get("awardedAt"),
                        "codiceIpa": ipa,
                    }
    print(f"[{time.time()-t0:.1f}s] Loaded {len(contracts):,} IPA 2025 CIGs and {len(ent_award_extra):,} IPA awards", flush=True)

    # 6. Scan anac-operator-history (*.jsonl.gz + *.pack) for all 2025 awards
    # Collect contract_winners and supplier metadata, and enrich contracts (both IPA and non-IPA!)
    suppliers: dict[str, dict[str, Any]] = {}
    winners_seen: set[tuple[str, str, str]] = set()
    winner_rows_raw: list[tuple[str, str, str, bool, float | None]] = []  # (cig, award_id, sup_ref, is_shared, amt_raw)

    for idx_path in sorted(glob.glob(str(data_dir / "anac-operator-history" / "*.jsonl.gz"))):
        pack_path = idx_path.replace(".jsonl.gz", ".pack")
        with open(pack_path, "rb") as pack_f, gzip.open(idx_path, "rt", encoding="utf-8") as idx_f:
            for line in idx_f:
                rec = json.loads(line)
                ym = rec.get("yearMax")
                if ym is not None and ym < 2025 and not (rec.get("screening2025") or {}).get("matchedCigs"):
                    continue
                op_ref = rec["ref"]
                op_name = clean_str(rec.get("name"), 200) or op_ref
                op_variants = int(rec.get("nameVariants") or 1)

                op_has_2025 = False
                for blk in rec.get("detail", {}).get("blocks", []):
                    pack_f.seek(blk["offset"])
                    bobj = json.loads(gzip.decompress(pack_f.read(blk["bytes"])).decode("utf-8"))
                    for aw in bobj.get("awards", []):
                        pr = aw.get("procedure") or {}
                        cig = aw["cig"]
                        if pr.get("cigYear") != 2025 and cig not in contracts:
                            continue
                        op_has_2025 = True
                        aid = str(aw["awardId"])
                        amt_raw = parse_amount(aw.get("amount"))
                        amt_st = aw.get("amountStatus")
                        attr = aw.get("attribution") or "single-operator"
                        awarded_at = aw.get("awardedAt")
                        is_shared = attr != "single-operator"

                        wkey = (cig, aid, op_ref)
                        if wkey not in winners_seen:
                            winners_seen.add(wkey)
                            winner_rows_raw.append((cig, aid, op_ref, is_shared, amt_raw))

                        # Enrich or create contract row
                        c = contracts.get(cig)
                        if c is None:
                            auth_ref = pr.get("authorityRef") or "authority-unknown"
                            auth_lbl = clean_str(pr.get("authorityLabel"), 200)
                            if auth_ref not in authorities:
                                authorities[auth_ref] = {
                                    "authority_id": auth_ref,
                                    "codice_ipa": None,
                                    "cf_ente": None,
                                    "name": auth_lbl or auth_ref,
                                    "entity_type": "Stazione appaltante non-IPA",
                                    "category_code": None,
                                    "istat_code": None,
                                    "comune": None,
                                    "provincia": None,
                                    "region": None,
                                }
                            elif auth_lbl and not authorities[auth_ref]["name"]:
                                authorities[auth_ref]["name"] = auth_lbl
                            # Infer month from awarded_at if 2025
                            pm = int(awarded_at[5:7]) if awarded_at and awarded_at.startswith("2025-") and awarded_at[5:7].isdigit() else None
                            c = {
                                "cig": cig,
                                "published_at": None,
                                "pub_month": pm,
                                "object_text": None,
                                "cpv_code": None,
                                "cpv_division": None,
                                "sector": None,
                                "procedure_raw": None,
                                "procedure_class": "non_disponibile",
                                "realization_raw": None,
                                "is_accordo_quadro": False,
                                "is_derived_from_aq": False,
                                "is_pnrr": False,
                                "state": None,
                                "authority_id": auth_ref,
                                "codice_ipa": None,
                                "region": None,
                                "lot_amount_raw": None,
                                "lot_amount_status": None,
                                "has_award": False,
                                "award_id": None,
                                "awarded_at": None,
                                "award_count": 0,
                                "award_amount_raw": None,
                                "award_amount_status": None,
                                "attribution": None,
                                "winner_count": 0,
                                "is_rti_or_group": False,
                                "primary_supplier_ref": None,
                                "_awards_seen": set(),
                            }
                            contracts[cig] = c
                        else:
                            # Backfill authority name if missing from IPA
                            if not authorities[c["authority_id"]]["name"] and pr.get("authorityLabel"):
                                authorities[c["authority_id"]]["name"] = clean_str(pr.get("authorityLabel"), 200)

                        # Populate procedure metadata if not yet populated
                        if c["object_text"] is None and pr.get("description"):
                            desc = clean_str(pr.get("description"), 500)
                            c["object_text"] = desc
                            if desc and PNRR_RE.search(desc):
                                c["is_pnrr"] = True
                        if c["cpv_code"] is None and pr.get("cpvCode"):
                            cc = clean_str(pr.get("cpvCode"), 20)
                            cl = clean_str(pr.get("cpvLabel"), 200)
                            c["cpv_code"] = cc
                            c["cpv_division"] = cc[:2] if cc and len(cc) >= 2 and cc[:2].isdigit() else None
                            if cc and cl and cc not in cpv_catalog:
                                cpv_catalog[cc] = cl
                        if c["sector"] is None and pr.get("category"):
                            c["sector"] = clean_str(pr.get("category"), 32)
                        if c["procedure_raw"] is None and pr.get("procedure"):
                            c["procedure_raw"] = clean_str(pr.get("procedure"), 150)
                        if c["realization_raw"] is None and pr.get("realization"):
                            c["realization_raw"] = clean_str(pr.get("realization"), 180)
                        if c["state"] is None and pr.get("state"):
                            c["state"] = clean_str(pr.get("state"), 40)
                        if c["lot_amount_raw"] is None and pr.get("lotAmount") is not None:
                            c["lot_amount_raw"] = parse_amount(pr.get("lotAmount"))
                            c["lot_amount_status"] = pr.get("lotAmountStatus")

                        # Award aggregation on contract (dedupe by award_id)
                        if aid not in c["_awards_seen"]:
                            c["_awards_seen"].add(aid)
                            c["has_award"] = True
                            c["award_count"] += 1
                            if c["award_id"] is None:
                                c["award_id"] = aid
                                c["awarded_at"] = awarded_at
                                c["award_amount_raw"] = amt_raw
                                c["award_amount_status"] = amt_st
                                c["attribution"] = attr
                            else:
                                # Rare multi-award CIG: sum raw amounts
                                if amt_raw is not None:
                                    c["award_amount_raw"] = round((c["award_amount_raw"] or 0.0) + amt_raw, 2)
                                if attr != "single-operator":
                                    c["attribution"] = attr

                        c["winner_count"] += 1
                        if is_shared or c["winner_count"] > 1:
                            c["is_rti_or_group"] = True
                        if c["primary_supplier_ref"] is None:
                            c["primary_supplier_ref"] = op_ref

                if op_has_2025 and op_ref not in suppliers:
                    suppliers[op_ref] = {
                        "supplier_ref": op_ref,
                        "name": op_name,
                        "name_variants": op_variants,
                    }

    print(f"[{time.time()-t0:.1f}s] Scanned op-history: {len(contracts):,} union CIGs, {len(winner_rows_raw):,} winner links, {len(suppliers):,} suppliers", flush=True)

    # 7. Merge remaining IPA awards that had ambiguous/no-awardee (not in op-history)
    added_ambig = 0
    for (cig, aid), ea in ent_award_extra.items():
        c = contracts.get(cig)
        if c is None:
            continue
        if aid not in c["_awards_seen"]:
            c["_awards_seen"].add(aid)
            c["has_award"] = True
            c["award_count"] += 1
            if c["award_id"] is None:
                c["award_id"] = aid
                c["awarded_at"] = ea["awardedAt"]
                c["award_amount_raw"] = ea["amount"]
                c["award_amount_status"] = ea["amountStatus"]
                c["attribution"] = ea["attribution"]
            else:
                if ea["amount"] is not None:
                    c["award_amount_raw"] = round((c["award_amount_raw"] or 0.0) + ea["amount"], 2)
            added_ambig += 1
    print(f"[{time.time()-t0:.1f}s] Merged {added_ambig:,} ambiguous/no-awardee IPA awards", flush=True)

    # 8. Finalize contract flags, anomaly detection, and cleaned amounts
    anomaly_counts: Counter[str] = Counter()
    anomaly_raw_sums: defaultdict[str, float] = defaultdict(float)
    anomaly_examples: list[dict[str, Any]] = []

    for c in contracts.values():
        c.pop("_awards_seen", None)
        proc_cls = normalize_procedure_class(c["procedure_raw"], c["realization_raw"])
        c["procedure_class"] = proc_cls
        real_u = (c["realization_raw"] or "").upper()
        proc_u = (c["procedure_raw"] or "").upper()
        c["is_accordo_quadro"] = real_u == "ACCORDO QUADRO"
        c["is_derived_from_aq"] = ("DISCENDENTE DA ACCORDO QUADRO" in real_u) or ("ADESIONE AD ACCORDO QUADRO" in proc_u)

        c["lot_amount_clean"] = clean_lot_amount(
            c["lot_amount_raw"],
            c.pop("lot_amount_status", None),
            proc_cls,
            c["is_accordo_quadro"],
            c["is_derived_from_aq"],
            c["realization_raw"],
        )

        aw_clean, is_clean, flag, reason = detect_amount_anomaly(
            c["award_amount_raw"],
            c.pop("award_amount_status", None),
            c["lot_amount_raw"],
            proc_cls,
            c["sector"],
            c["is_accordo_quadro"],
            c["is_derived_from_aq"],
            c["realization_raw"],
        )
        c["award_amount_clean"] = aw_clean
        c["is_amount_clean"] = is_clean
        c["amount_anomaly_flag"] = flag
        c["amount_anomaly_reason"] = reason

        if flag:
            anomaly_counts[flag] += 1
            anomaly_raw_sums[flag] += (c["award_amount_raw"] or 0.0)
            if not is_clean and (c["award_amount_raw"] or 0.0) >= 100_000_000:
                anomaly_examples.append({
                    "cig": c["cig"],
                    "flag": flag,
                    "reason": reason,
                    "award_amount_raw": c["award_amount_raw"],
                    "lot_amount_raw": c["lot_amount_raw"],
                    "procedure_class": proc_cls,
                    "authority_name": authorities[c["authority_id"]]["name"],
                    "supplier_name": suppliers[c["primary_supplier_ref"]]["name"] if c["primary_supplier_ref"] in suppliers else None,
                    "object_text": (c["object_text"] or "")[:140],
                })

    anomaly_examples.sort(key=lambda x: -(x["award_amount_raw"] or 0))
    print(f"[{time.time()-t0:.1f}s] Anomaly detection done: {dict(anomaly_counts)}", flush=True)

    # 9. Build contract_winners + aggregate suppliers & authorities & repeated direct awards
    sup_stats: dict[str, dict[str, Any]] = {}
    for ref, s in suppliers.items():
        sup_stats[ref] = {
            "supplier_ref": ref,
            "name": s["name"],
            "name_variants": s["name_variants"],
            "awards_count": 0,
            "cigs": set(),
            "single_op_awards_count": 0,
            "shared_awards_count": 0,
            "total_award_raw": 0.0,
            "total_attributed_clean": 0.0,
            "authorities": set(),
            "cpv_divs": Counter(),
            "sectors": Counter(),
            "direct_awards_count": 0,
            "direct_awards_clean": 0.0,
            "anomaly_count": 0,
        }

    auth_sup_totals: dict[str, defaultdict[str, float]] = defaultdict(lambda: defaultdict(float))
    # Repeated direct awards: (authority_id, supplier_ref, cpv_division) -> stats
    rep_direct: dict[tuple[str, str, str], dict[str, Any]] = {}

    final_winners: list[dict[str, Any]] = []
    for cig, aid, op_ref, is_shared, amt_raw in winner_rows_raw:
        c = contracts[cig]
        # Only attribute clean amount when single-operator and contract amount is clean
        if not is_shared and c["is_amount_clean"] and amt_raw is not None and amt_raw >= 0:
            attr_clean = amt_raw
        else:
            attr_clean = None

        final_winners.append({
            "cig": cig,
            "award_id": aid,
            "supplier_ref": op_ref,
            "is_shared": is_shared,
            "award_amount_raw": amt_raw,
            "attributed_amount_clean": attr_clean,
        })

        ss = sup_stats[op_ref]
        ss["awards_count"] += 1
        ss["cigs"].add(cig)
        ss["authorities"].add(c["authority_id"])
        if is_shared:
            ss["shared_awards_count"] += 1
        else:
            ss["single_op_awards_count"] += 1
        if amt_raw is not None and amt_raw > 0:
            ss["total_award_raw"] += amt_raw
        if attr_clean is not None:
            ss["total_attributed_clean"] += attr_clean
            auth_sup_totals[c["authority_id"]][op_ref] += attr_clean
        if c["cpv_division"]:
            ss["cpv_divs"][c["cpv_division"]] += 1
        if c["sector"]:
            ss["sectors"][c["sector"]] += 1
        if c["procedure_class"] == "affidamento_diretto":
            ss["direct_awards_count"] += 1
            if attr_clean is not None:
                ss["direct_awards_clean"] += attr_clean
        if not c["is_amount_clean"]:
            ss["anomaly_count"] += 1

        # Repeated pure direct awards signal (clean, single-operator, not AQ, not derived)
        if (
            c["procedure_class"] == "affidamento_diretto"
            and not c["is_accordo_quadro"]
            and not c["is_derived_from_aq"]
            and attr_clean is not None
            and attr_clean > 0
        ):
            div = c["cpv_division"] or "ND"
            rkey = (c["authority_id"], op_ref, div)
            rd = rep_direct.get(rkey)
            if rd is None:
                rd = {
                    "authority_id": c["authority_id"],
                    "supplier_ref": op_ref,
                    "cpv_division": div,
                    "sector": c["sector"],
                    "contracts_count": 0,
                    "total_clean": 0.0,
                    "max_single": 0.0,
                    "band_35k_40k": 0,
                    "band_120k_140k": 0,
                    "band_135k_150k": 0,
                }
                rep_direct[rkey] = rd
            rd["contracts_count"] += 1
            rd["total_clean"] += attr_clean
            if attr_clean > rd["max_single"]:
                rd["max_single"] = attr_clean
            if 35_000 <= attr_clean <= 40_000:
                rd["band_35k_40k"] += 1
            if 120_000 <= attr_clean <= 140_000:
                rd["band_120k_140k"] += 1
            if 135_000 <= attr_clean <= 150_000:
                rd["band_135k_150k"] += 1

    # Finalize suppliers
    final_suppliers: list[dict[str, Any]] = []
    for ss in sup_stats.values():
        final_suppliers.append({
            "supplier_ref": ss["supplier_ref"],
            "name": ss["name"],
            "name_variants": ss["name_variants"],
            "awards_count": ss["awards_count"],
            "cigs_count": len(ss["cigs"]),
            "single_op_awards_count": ss["single_op_awards_count"],
            "shared_awards_count": ss["shared_awards_count"],
            "total_award_raw": round(ss["total_award_raw"], 2),
            "total_attributed_clean": round(ss["total_attributed_clean"], 2),
            "distinct_authorities_count": len(ss["authorities"]),
            "top_cpv_division": ss["cpv_divs"].most_common(1)[0][0] if ss["cpv_divs"] else None,
            "top_sector": ss["sectors"].most_common(1)[0][0] if ss["sectors"] else None,
            "direct_awards_count": ss["direct_awards_count"],
            "direct_awards_clean": round(ss["direct_awards_clean"], 2),
            "anomaly_count": ss["anomaly_count"],
        })
    final_suppliers.sort(key=lambda x: (-x["total_attributed_clean"], x["supplier_ref"]))

    # Finalize authorities & concentration
    auth_agg: dict[str, dict[str, Any]] = {}
    for aid, a in authorities.items():
        auth_agg[aid] = {
            **a,
            "cigs_count": 0,
            "awarded_cigs_count": 0,
            "awards_count": 0,
            "total_lot_clean": 0.0,
            "total_award_raw": 0.0,
            "total_award_clean": 0.0,
            "direct_awards_count": 0,
            "direct_awards_clean": 0.0,
            "anomaly_count": 0,
        }

    # Breakdowns accumulators
    breakdowns: dict[tuple[str, str], dict[str, Any]] = {}

    def acc_bd(dim: str, key: str, label: str, c: dict[str, Any]) -> None:
        b = breakdowns.get((dim, key))
        if b is None:
            b = {
                "dimension": dim,
                "key": key,
                "label": label,
                "cigs_count": 0,
                "awarded_cigs_count": 0,
                "lot_clean": 0.0,
                "award_raw": 0.0,
                "award_clean": 0.0,
                "award_clean_no_aq": 0.0,
                "direct_cigs_count": 0,
                "direct_award_clean": 0.0,
                "anomaly_count": 0,
            }
            breakdowns[(dim, key)] = b
        b["cigs_count"] += 1
        if c["has_award"]:
            b["awarded_cigs_count"] += 1
        if c["lot_amount_clean"]:
            b["lot_clean"] += c["lot_amount_clean"]
        if c["award_amount_raw"] and c["award_amount_raw"] > 0:
            b["award_raw"] += c["award_amount_raw"]
        if c["award_amount_clean"] and c["award_amount_clean"] > 0:
            b["award_clean"] += c["award_amount_clean"]
            if not c["is_accordo_quadro"]:
                b["award_clean_no_aq"] += c["award_amount_clean"]
        if c["procedure_class"] == "affidamento_diretto":
            b["direct_cigs_count"] += 1
            if c["award_amount_clean"] and c["award_amount_clean"] > 0:
                b["direct_award_clean"] += c["award_amount_clean"]
        if not c["is_amount_clean"]:
            b["anomaly_count"] += 1

    # National KPI accumulators
    nat = {
        "cigs_total": 0,
        "cigs_ipa": 0,
        "cigs_non_ipa": 0,
        "cigs_awarded": 0,
        "cigs_unawarded": 0,
        "awards_total": 0,
        "winner_links_total": len(final_winners),
        "suppliers_total": len(final_suppliers),
        "authorities_total": 0,
        "authorities_ipa": 0,
        "lot_raw_sum": 0.0,
        "lot_clean_sum": 0.0,
        "award_raw_sum": 0.0,
        "award_clean_sum": 0.0,
        "award_clean_no_aq_sum": 0.0,
        "aq_cigs_count": 0,
        "aq_award_clean_sum": 0.0,
        "derived_aq_cigs_count": 0,
        "derived_aq_award_clean_sum": 0.0,
        "direct_cigs_count": 0,
        "direct_award_clean_sum": 0.0,
        "pnrr_cigs_count": 0,
        "pnrr_award_clean_sum": 0.0,
        "rti_cigs_count": 0,
        "hard_anomaly_count": 0,
        "hard_anomaly_raw_sum": 0.0,
        "soft_warning_count": 0,
    }

    for c in contracts.values():
        nat["cigs_total"] += 1
        if c["codice_ipa"]:
            nat["cigs_ipa"] += 1
        else:
            nat["cigs_non_ipa"] += 1
        if c["has_award"]:
            nat["cigs_awarded"] += 1
            nat["awards_total"] += c["award_count"]
        else:
            nat["cigs_unawarded"] += 1
        if c["lot_amount_raw"] and c["lot_amount_raw"] > 0:
            nat["lot_raw_sum"] += c["lot_amount_raw"]
        if c["lot_amount_clean"] and c["lot_amount_clean"] > 0:
            nat["lot_clean_sum"] += c["lot_amount_clean"]
        if c["award_amount_raw"] and c["award_amount_raw"] > 0:
            nat["award_raw_sum"] += c["award_amount_raw"]
        if c["award_amount_clean"] and c["award_amount_clean"] > 0:
            nat["award_clean_sum"] += c["award_amount_clean"]
            if not c["is_accordo_quadro"]:
                nat["award_clean_no_aq_sum"] += c["award_amount_clean"]
        if c["is_accordo_quadro"]:
            nat["aq_cigs_count"] += 1
            nat["aq_award_clean_sum"] += (c["award_amount_clean"] or 0.0)
        if c["is_derived_from_aq"]:
            nat["derived_aq_cigs_count"] += 1
            nat["derived_aq_award_clean_sum"] += (c["award_amount_clean"] or 0.0)
        if c["procedure_class"] == "affidamento_diretto":
            nat["direct_cigs_count"] += 1
            nat["direct_award_clean_sum"] += (c["award_amount_clean"] or 0.0)
        if c["is_pnrr"]:
            nat["pnrr_cigs_count"] += 1
            nat["pnrr_award_clean_sum"] += (c["award_amount_clean"] or 0.0)
        if c["is_rti_or_group"]:
            nat["rti_cigs_count"] += 1
        if not c["is_amount_clean"]:
            nat["hard_anomaly_count"] += 1
            nat["hard_anomaly_raw_sum"] += (c["award_amount_raw"] or 0.0)
        elif c["amount_anomaly_flag"]:
            nat["soft_warning_count"] += 1

        # Authority rollup
        aa = auth_agg[c["authority_id"]]
        aa["cigs_count"] += 1
        if c["has_award"]:
            aa["awarded_cigs_count"] += 1
            aa["awards_count"] += c["award_count"]
        if c["lot_amount_clean"]:
            aa["total_lot_clean"] += c["lot_amount_clean"]
        if c["award_amount_raw"] and c["award_amount_raw"] > 0:
            aa["total_award_raw"] += c["award_amount_raw"]
        if c["award_amount_clean"] and c["award_amount_clean"] > 0:
            aa["total_award_clean"] += c["award_amount_clean"]
        if c["procedure_class"] == "affidamento_diretto":
            aa["direct_awards_count"] += 1
            if c["award_amount_clean"] and c["award_amount_clean"] > 0:
                aa["direct_awards_clean"] += c["award_amount_clean"]
        if not c["is_amount_clean"]:
            aa["anomaly_count"] += 1

        # Breakdowns
        sec = c["sector"] or "NON_DISPONIBILE"
        acc_bd("sector", sec, sec, c)
        div = c["cpv_division"] or "ND"
        acc_bd("cpv_division", div, CPV_DIVISION_LABELS.get(div, f"Divisione CPV {div}"), c)
        acc_bd("procedure_class", c["procedure_class"], c["procedure_class"], c)
        reg = c["region"] or "Non attribuita / Nazionale"
        acc_bd("region", reg, reg, c)
        if c["pub_month"]:
            mkey = f"2025-{c['pub_month']:02d}"
            acc_bd("month", mkey, mkey, c)

    final_authorities: list[dict[str, Any]] = []
    for aid, aa in auth_agg.items():
        if aa["cigs_count"] == 0:
            continue
        sup_map = auth_sup_totals.get(aid, {})
        if aa["awarded_cigs_count"] >= 3 and sup_map:
            t1_ref, t1_sh, t3_sh, hhi = compute_concentration(sup_map)
        else:
            t1_ref, t1_sh, t3_sh, hhi = None, None, None, None
        final_authorities.append({
            "authority_id": aid,
            "codice_ipa": aa["codice_ipa"],
            "cf_ente": aa["cf_ente"],
            "name": aa["name"] or aid,
            "entity_type": aa["entity_type"],
            "category_code": aa["category_code"],
            "istat_code": aa["istat_code"],
            "comune": aa["comune"],
            "provincia": aa["provincia"],
            "region": aa["region"],
            "cigs_count": aa["cigs_count"],
            "awarded_cigs_count": aa["awarded_cigs_count"],
            "awards_count": aa["awards_count"],
            "total_lot_clean": round(aa["total_lot_clean"], 2),
            "total_award_raw": round(aa["total_award_raw"], 2),
            "total_award_clean": round(aa["total_award_clean"], 2),
            "direct_awards_count": aa["direct_awards_count"],
            "direct_awards_clean": round(aa["direct_awards_clean"], 2),
            "distinct_suppliers_count": len(sup_map),
            "top1_supplier_ref": t1_ref,
            "top1_share": t1_sh,
            "top3_share": t3_sh,
            "hhi": hhi,
            "anomaly_count": aa["anomaly_count"],
        })
    final_authorities.sort(key=lambda x: (-x["total_award_clean"], x["authority_id"]))
    nat["authorities_total"] = len(final_authorities)
    nat["authorities_ipa"] = sum(1 for a in final_authorities if a["codice_ipa"])

    # Repeated direct awards signals (top 5,000 material signals: >=3 contracts, >=100k EUR)
    final_rep_direct: list[dict[str, Any]] = []
    for rd in rep_direct.values():
        if rd["contracts_count"] < 3 or rd["total_clean"] < 100_000:
            continue
        thresh = 150_000 if (rd["sector"] or "").upper() == "LAVORI" else 140_000
        a = auth_agg[rd["authority_id"]]
        s = suppliers[rd["supplier_ref"]]
        final_rep_direct.append({
            "authority_id": rd["authority_id"],
            "codice_ipa": a["codice_ipa"],
            "authority_name": a["name"] or rd["authority_id"],
            "region": a["region"],
            "supplier_ref": rd["supplier_ref"],
            "supplier_name": s["name"],
            "cpv_division": rd["cpv_division"],
            "cpv_division_label": CPV_DIVISION_LABELS.get(rd["cpv_division"], rd["cpv_division"]),
            "sector": rd["sector"],
            "contracts_count": rd["contracts_count"],
            "total_clean": round(rd["total_clean"], 2),
            "avg_contract": round(rd["total_clean"] / rd["contracts_count"], 2),
            "max_single": round(rd["max_single"], 2),
            "band_35k_40k": rd["band_35k_40k"],
            "band_120k_140k": rd["band_120k_140k"],
            "band_135k_150k": rd["band_135k_150k"],
            "threshold_eur": thresh,
            "exceeds_single_threshold": rd["total_clean"] > thresh,
        })
    final_rep_direct.sort(key=lambda x: (-x["total_clean"], -x["contracts_count"]))
    rep_direct_total_pairs = len(final_rep_direct)
    final_rep_direct = final_rep_direct[:5000]

    # Single-bid 2025 indicators from dvns_appalti_concorrenza
    with open(args.single_bid_json, encoding="utf-8") as f:
        sb_rows = json.load(f)

    # Round national KPIs & breakdowns
    for k in list(nat.keys()):
        if isinstance(nat[k], float):
            nat[k] = round(nat[k], 2)

    final_breakdowns = []
    for b in breakdowns.values():
        for k in ("lot_clean", "award_raw", "award_clean", "award_clean_no_aq", "direct_award_clean"):
            b[k] = round(b[k], 2)
        final_breakdowns.append(b)
    final_breakdowns.sort(key=lambda x: (x["dimension"], -x["award_clean"], x["key"]))

    # CPV catalog
    final_cpv = [
        {
            "cpv_code": code,
            "cpv_division": code[:2] if len(code) >= 2 and code[:2].isdigit() else None,
            "cpv_label": label,
            "division_label": CPV_DIVISION_LABELS.get(code[:2], None) if len(code) >= 2 else None,
        }
        for code, label in sorted(cpv_catalog.items())
    ]

    # Anomaly summary
    final_anomalies = [
        {
            "flag": flag,
            "is_hard_exclusion": flag not in ("large_in_house_or_concession_gt_1b", "direct_above_threshold", "award_lot_ratio_2x_10x"),
            "contracts_count": cnt,
            "raw_award_sum": round(anomaly_raw_sums[flag], 2),
        }
        for flag, cnt in sorted(anomaly_counts.items(), key=lambda x: -anomaly_raw_sums[x[0]])
    ]

    # Reconciliation against anac-entity-procurement-coverage.json
    with open(data_dir / "anac-entity-procurement-coverage.json", encoding="utf-8") as f:
        cov = json.load(f)
    reconciliation = {
        "anac_2025_cigs_primary": cov["coverage"]["procedures"]["primaryRows"],
        "dvns_pilot_2025_cigs": nat["cigs_total"],
        "cigs_coverage_pct": round(nat["cigs_total"] / cov["coverage"]["procedures"]["primaryRows"] * 100, 2),
        "cigs_gap_non_ipa_unawarded": cov["coverage"]["procedures"]["primaryRows"] - nat["cigs_total"],
        "anac_2025_lot_positive_sum": round(float(cov["amounts"]["procedureLot"]["positiveSum"]), 2),
        "anac_2025_awards_in_cohort": cov["reconciliation"]["awardPairsInCohort"],
        "dvns_pilot_2025_awards": nat["awards_total"],
        "awards_coverage_pct": round(nat["awards_total"] / cov["reconciliation"]["awardPairsInCohort"] * 100, 2),
        "anac_2025_awards_positive_sum": round(float(cov["amounts"]["awardContributionInCohort"]["positiveSum"]), 2),
        "dvns_pilot_2025_award_raw_sum": nat["award_raw_sum"],
        "dvns_pilot_2025_award_clean_sum": nat["award_clean_sum"],
        "dvns_pilot_2025_award_clean_no_aq_sum": nat["award_clean_no_aq_sum"],
        "dvns_entity_page_2025_cigs": 1286338,
        "dvns_entity_page_2025_awards": 1138803,
        "dvns_entity_page_2025_entities": 23737,
    }

    # Write gzipped JSONL outputs
    print(f"[{time.time()-t0:.1f}s] Writing output artifacts to {out_dir}...", flush=True)
    files_meta = {}
    for name, iterable in [
        ("contracts.jsonl.gz", (contracts[k] for k in sorted(contracts.keys()))),
        ("contract_winners.jsonl.gz", iter(final_winners)),
        ("suppliers.jsonl.gz", iter(final_suppliers)),
        ("authorities.jsonl.gz", iter(final_authorities)),
        ("cpv_catalog.jsonl.gz", iter(final_cpv)),
        ("agg_breakdowns.jsonl.gz", iter(final_breakdowns)),
        ("agg_repeated_direct_awards.jsonl.gz", iter(final_rep_direct)),
        ("agg_anomalies_summary.jsonl.gz", iter(final_anomalies)),
        ("agg_single_bid_2025.jsonl.gz", iter(sb_rows)),
    ]:
        cnt, sha, sz = write_jsonl_gz(out_dir / name, iterable)
        files_meta[name] = {"rows": cnt, "sha256": sha, "bytes": sz}

    receipt = {
        "schemaVersion": 1,
        "dataset": "dvns-appalti-2025",
        "generatedAt": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "cutoff": {
            "anac_cig_2025": "2025-12-31 (12 monthly ZIP snapshots)",
            "anac_aggiudicazioni": "2026-01-15",
            "anac_aggiudicatari": "2026-01-23",
            "anac_concorrenza_offerta_unica": "2026-10-31",
            "ipa_amministrazioni": "2027-01-02",
        },
        "licences": {
            "ANAC BDNCP": "CC BY-SA 4.0",
            "Indice PA (AgID)": "CC BY 4.0",
            "ISTAT": "CC BY 4.0",
        },
        "privacy": {
            "containsPersonalTaxIds": False,
            "supplierIdentifier": "opaque DVNS op-######## ref + public company name",
        },
        "nationalKpis": nat,
        "reconciliation": reconciliation,
        "repeatedDirectSignalsTotalPairs": rep_direct_total_pairs,
        "anomaliesSummary": final_anomalies,
        "topAnomalyExamples": anomaly_examples[:25],
        "files": files_meta,
    }
    receipt_path = out_dir / "receipt.json"
    with open(receipt_path, "w", encoding="utf-8") as f:
        json.dump(receipt, f, indent=2, ensure_ascii=False)

    print(f"[{time.time()-t0:.1f}s] BUILD COMPLETE!", flush=True)
    print(json.dumps({
        "nationalKpis": nat,
        "reconciliation": reconciliation,
        "repeatedDirectSignalsTotalPairs": rep_direct_total_pairs,
        "anomaliesSummary": final_anomalies,
        "files": files_meta,
    }, indent=2, ensure_ascii=False))


if __name__ == "__main__":
    main()
