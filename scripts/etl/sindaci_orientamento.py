#!/usr/bin/env python3
"""Mayors in charge and their supporting lists, classified by coalition (issue #1153).

The Anagrafe degli amministratori locali e regionali (Ministero dell'Interno)
publishes sindaciincarica.csv with, for every mayor in charge, the supporting
lists in `lista_appartenenza/collegamento`. Eligendo open data has the lists
linked to each candidate, but no official coalition label. We therefore use
the Anagrafe list field and a deterministic, published rule that recognises
national parties in the list names; the original list names always stay in
the output. No list means "non-disponibile", never "civica".

  --fetch                     download the two official files and build the dataset
  --input-dir DIR             build from the two files already downloaded in DIR
  --output FILE               write the JSON dataset (outside the repo)
  --check FILE                validate an existing dataset offline
"""

from __future__ import annotations

import argparse
import csv
import hashlib
import io
import json
import os
import re
import sys
import unicodedata
import urllib.request
from datetime import date, datetime
from difflib import SequenceMatcher
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[2]
CACHE_DIR = Path(os.environ.get("XDG_CACHE_HOME", Path.home() / ".cache")) / "dvns" / "sindaci-orientamento"
ANAGRAFE_URL = "https://dait.interno.gov.it/documenti/sindaciincarica.csv"
ANAGRAFE_LANDING = "https://dait.interno.gov.it/elezioni/open-data/amministratori-locali-e-regionali-in-carica"
ISTAT_URL = "https://www.istat.it/storage/codici-unita-amministrative/Elenco-comuni-italiani.xlsx"
ISTAT_LANDING = "https://www.istat.it/classificazione/codici-dei-comuni-delle-province-e-delle-regioni"
ANAGRAFE_FILE = "sindaciincarica.csv"
ISTAT_FILE = "elenco-comuni-italiani.xlsx"
EXPECTED_ANAGRAFE_HEADERS = [
    "codice_regione",
    "codice_provincia",
    "codice_comune",
    "denominazione_comune",
    "sigla_provincia",
    "popolazione_censita_alla_data_elezione",
    "cognome",
    "nome",
    "sesso",
    "data_nascita",
    "luogo_nascita",
    "livello_carica",
    "descrizione_carica",
    "data_elezione",
    "data_entrata_in_carica",
    "lista_appartenenza/collegamento",
    "titolo_studio",
    "professione",
]
EXPECTED_ISTAT_HEADERS = [
    "Codice Regione",
    "Codice Provincia (Storico)(1)",
    "Progressivo del Comune (2)",
    "Codice Comune formato alfanumerico",
    "Denominazione in italiano",
    "Sigla automobilistica",
    "Codice Catastale del Comune",
]
CLASSIFICATIONS = ("centrosinistra", "centrodestra", "civica", "altro")
MISSING_LIST = "non-disponibile"
MIN_ANAGRAFE_ROWS = 5000
MIN_ISTAT_ROWS = 5000
# Each rule matches a name in a normalised list; family drives the coalition.
PARTY_RULES: list[tuple[str, str, str, str]] = [
    ("pd", "Partito Democratico", "sinistra", r"\bPARTITO DEMOCRATICO\b|(?:^| - )PD(?:$| - )"),
    ("ds", "Democratici di Sinistra", "sinistra", r"\bDEMOCRATICI DI SINISTRA\b"),
    ("si", "Sinistra Italiana", "sinistra", r"\bSINISTRA ITALIANA\b"),
    ("sel", "Sinistra Ecologia Libertà", "sinistra", r"\bSINISTRA ECOLOGIA LIBERTA\b|(?:^| - )SEL(?:$| - )"),
    ("avs", "Alleanza Verdi e Sinistra", "sinistra", r"\bALLEANZA VERDI E SINISTRA\b|(?:^| - )AVS(?:$| - )"),
    ("verdi", "Verdi", "sinistra", r"(?:^| - )VERDI(?:$| - | EUROPEI\b)|\bEUROPA VERDE\b|\bFEDERAZIONE DEI VERDI\b"),
    ("piu_europa", "+Europa", "sinistra", r"\bPIU EUROPA\b"),
    ("psi", "Partito Socialista Italiano", "sinistra", r"\bPARTITO SOCIALISTA ITALIANO\b|(?:^| - )PSI(?:$| - )"),
    ("articolo_uno", "Articolo Uno", "sinistra", r"\bARTICOLO UNO\b"),
    ("demos", "Demos", "sinistra", r"(?:^| - )DEMOS(?:$| - | DEMOCRAZIA)"),
    ("rc", "Rifondazione Comunista", "sinistra", r"\bRIFONDAZIONE COMUNISTA\b|\bPARTITO COMUNISTA\b|(?:^| - )PRC(?:$| - )"),
    ("leu", "Liberi e Uguali", "sinistra", r"\bLIBERI E UGUALI\b|(?:^| - )LEU(?:$| - )"),
    ("possibile", "Possibile", "sinistra", r"(?:^| - )POSSIBILE(?:$| - )"),
    ("fdi", "Fratelli d'Italia", "destra", r"\bFRATELLI D ITALIA\b|(?:^| - )FDI(?:$| - )"),
    ("lega", "Lega", "destra", r"(?:^| - )LEGA(?:$| - | (?:SALVINI|NORD|LOMBARDIA|PIEMONTE|VENETO|LIGURIA|ABRUZZO|PUGLIA|SARDEGNA|SICILIA|CAMPANIA|CALABRIA|BASILICATA|MOLISE|UMBRIA|MARCHE|TOSCANA|LAZIO|FRIULI|TRENTINO|ALTO ADIGE|VALLE D AOSTA)\b)"),
    ("fi", "Forza Italia", "destra", r"\bFORZA ITALIA\b|(?:^| - )FI(?:$| - )"),
    ("noi_moderati", "Noi Moderati", "destra", r"\bNOI MODERATI\b"),
    ("udc", "UDC", "destra", r"(?:^| - )UDC(?:$| - )|\bUNIONE DI CENTRO\b|\bUNIONE DEI DEMOCRATICI CRISTIANI\b"),
    ("pdl", "Popolo della Libertà", "destra", r"\bPOPOLO DELLA LIBERTA\b|(?:^| - )PDL(?:$| - )"),
    ("an", "Alleanza Nazionale", "destra", r"\bALLEANZA NAZIONALE\b"),
    ("m5s", "Movimento 5 Stelle", "m5s", r"\bMOVIMENTO 5 STELLE\b|\bMOVIMENTO CINQUE STELLE\b|(?:^| - )M5S(?:$| - )|\b5 STELLE\b"),
    ("azione", "Azione", "centro", r"(?:^| - )AZIONE(?:$| - | CON\b| SIAMO\b| ITALIA VIVA\b)"),
    ("italia_viva", "Italia Viva", "centro", r"\bITALIA VIVA\b|(?:^| - )IV(?:$| - )"),
    ("radicali", "Radicali Italiani", "centro", r"\bRADICALI ITALIANI\b"),
    ("dc", "Democrazia Cristiana", "centro", r"\bDEMOCRAZIA CRISTIANA\b|(?:^| - )DC(?:$| - )"),
    ("noi_di_centro", "Noi di Centro", "centro", r"(?:^| - )NOI DI CENTRO(?:$| - )"),
    ("pri", "Partito Repubblicano Italiano", "centro", r"\bPARTITO REPUBBLICANO ITALIANO\b|(?:^| - )PRI(?:$| - )"),
    ("svp", "Suedtiroler Volkspartei", "autonomista", r"\bSUEDTIROLER VOLKSPARTEI\b|\bSUDTIROLER VOLKSPARTEI\b|\bSU DTIROLER VOLKSPARTEI\b|\bSVP\b"),
    ("union_valdotaine", "Union Valdôtaine", "autonomista", r"\bUNION VALDOTAINE\b"),
    ("stella_alpina", "Stella Alpina", "autonomista", r"(?:^| - )STELLA ALPINA(?:$| - )"),
    ("edelweiss", "Edelweiss", "autonomista", r"(?:^| - )EDELWEISS(?:$| - )"),
    ("psd_azione", "Partito Sardo d'Azione", "autonomista", r"\bPARTITO SARDO D AZIONE\b"),
]
COMPILED_RULES = [(rule[0], rule[1], rule[2], re.compile(rule[3])) for rule in PARTY_RULES]
METODO = {
    "lista": (
        "L'anagrafe del Ministero dell'Interno pubblica per ogni sindaco in carica il campo "
        "lista_appartenenza/collegamento (liste separate da |). I file Eligendo danno le liste "
        "per candidato ma non una coalizione ufficiale; non vengono usati per attribuire un colore."
    ),
    "classificazione": (
        "I nomi delle liste sono confrontati con i nomi dei partiti nazionali (regole in regole). "
        "centrosinistra: partiti di sinistra, eventualmente con liste civiche o di centro; "
        "centrodestra: partiti di destra, eventualmente con liste civiche o di centro; "
        "civica: nessun partito nazionale riconosciuto; altro: partiti di entrambi i lati, M5S, "
        "centristi o autonomisti da soli o con altri partiti non di un solo lato. "
        "Le liste originali e i partiti riconosciuti restano sempre nel record."
    ),
    "limiti": (
        "La classificazione è una lettura delle liste, non una coalizione ufficiale: le liste "
        "civiche non vengono attribuite a un colore e i sindaci senza lista restano non-disponibile."
    ),
    "regole": [
        {"id": rule_id, "partito": name, "famiglia": family, "espressione": pattern}
        for rule_id, name, family, pattern in PARTY_RULES
    ],
}


class SindaciError(Exception):
    """A source or the dataset does not satisfy the contract."""


def sha256(payload: bytes) -> str:
    return hashlib.sha256(payload).hexdigest()


def normalise_name(value: str) -> str:
    text = unicodedata.normalize("NFKD", value).encode("ascii", "ignore").decode("ascii").upper()
    text = text.replace("'", " ").replace("’", " ").replace("`", " ")
    text = re.sub(r"[-./,;:#()]", " ", text)
    return re.sub(r"\s+", " ", text).strip()


def normalise_list_name(value: str) -> str:
    text = unicodedata.normalize("NFKD", value).encode("ascii", "ignore").decode("ascii").upper()
    text = text.replace("+", " PIU ").replace("'", " ").replace("’", " ").replace("`", " ")
    text = re.sub(r"[-–—]", " - ", text)
    text = re.sub(r"[./,;:#()]", " ", text)
    return re.sub(r"\s+", " ", text).strip()


def classify_lists(lists: list[str]) -> tuple[str | None, str, list[dict[str, str]]]:
    if not lists:
        return None, "lista non dichiarata o non pervenuta", []
    found: list[dict[str, str]] = []
    seen: set[str] = set()
    for raw in lists:
        normal = normalise_list_name(raw)
        for rule_id, party, family, pattern in COMPILED_RULES:
            if rule_id in seen or not pattern.search(normal):
                continue
            seen.add(rule_id)
            found.append({"id": rule_id, "partito": party, "famiglia": family})
    if not found:
        return "civica", "nessun partito nazionale riconosciuto nelle liste", found
    families = {item["famiglia"] for item in found}
    has_left = "sinistra" in families
    has_right = "destra" in families
    other = families - {"sinistra", "destra", "centro"}
    if has_left and not has_right and not other:
        return "centrosinistra", "solo partiti di sinistra o centro", found
    if has_right and not has_left and not other:
        return "centrodestra", "solo partiti di destra o centro", found
    if not has_left and not has_right:
        return "altro", "solo partiti di centro, M5S o autonomisti", found
    if has_left and has_right:
        return "altro", "partiti di entrambi i lati", found
    return "altro", "coalizione con M5S o autonomisti oltre a un lato", found


def parse_anagrafe(payload: bytes) -> tuple[list[dict[str, str]], str, int, int]:
    text = payload.decode("utf-8-sig")
    rows = list(csv.reader(io.StringIO(text), delimiter=";"))
    if len(rows) < 4:
        raise SindaciError("CSV anagrafe troppo corto")
    if "Sindaci" not in rows[0][0] and "sindaci" not in rows[0][0].lower():
        raise SindaciError("intestazione anagrafe inattesa")
    updated = None
    match = re.search(r"Aggiornato al\s+(\d{2}/\d{2}/\d{4})", rows[1][0])
    if match:
        updated = datetime.strptime(match.group(1), "%d/%m/%Y").date().isoformat()
    if not updated:
        raise SindaciError("anagrafe: data di aggiornamento non trovata")
    if rows[2] != EXPECTED_ANAGRAFE_HEADERS:
        raise SindaciError("colonne dell'anagrafe inattese")
    headers = rows[2]
    records: list[dict[str, str]] = []
    seen: dict[str, dict[str, str]] = {}
    duplicates = 0
    for line, values in enumerate(rows[3:], start=4):
        if len(values) != len(headers):
            raise SindaciError(f"anagrafe riga {line}: {len(values)} campi invece di {len(headers)}")
        record = dict(zip(headers, values))
        if record["descrizione_carica"] != "Sindaco":
            continue
        key = record["codice_regione"] + record["codice_provincia"] + record["codice_comune"]
        previous = seen.get(key)
        if previous is not None:
            if previous != record:
                raise SindaciError(f"anagrafe: due sindaci diversi per il comune {key}")
            duplicates += 1
            continue
        seen[key] = record
        records.append(record)
    if len(records) < MIN_ANAGRAFE_ROWS:
        raise SindaciError("anagrafe: troppi pochi sindaci")
    return records, updated or "", len(rows) - 3, duplicates


def parse_istat(payload: bytes) -> tuple[list[dict[str, str]], str]:
    try:
        from openpyxl import load_workbook
    except ImportError as error:  # pragma: no cover - dependency belongs to the ETL venv
        raise SindaciError("openpyxl non installato") from error
    book = load_workbook(io.BytesIO(payload), read_only=True, data_only=True)
    sheet = book.worksheets[0]
    date_match = re.search(r"(\d{2})_(\d{2})_(\d{4})", sheet.title or "")
    source_date = (
        date(int(date_match.group(3)), int(date_match.group(2)), int(date_match.group(1))).isoformat()
        if date_match
        else ""
    )
    rows = sheet.iter_rows(values_only=True)
    header = next(rows, None)
    if not header:
        raise SindaciError("foglio Istat vuoto")
    headers = [str(cell).strip() if cell is not None else "" for cell in header]
    for required in EXPECTED_ISTAT_HEADERS:
        if required not in headers:
            raise SindaciError(f"Istat: colonna {required!r} assente")
    index = {name: headers.index(name) for name in EXPECTED_ISTAT_HEADERS}
    out: list[dict[str, str]] = []
    for line, row in enumerate(rows, start=2):
        def cell(name: str) -> str:
            value = row[index[name]] if index[name] < len(row) else None
            return "" if value is None else str(value).strip()
        name = cell("Denominazione in italiano")
        if not name:
            continue
        out.append({
            "istat": cell("Codice Comune formato alfanumerico"),
            "catastale": cell("Codice Catastale del Comune"),
            "name": name,
            "normal": normalise_name(name),
            "sigla": cell("Sigla automobilistica"),
            "regione": cell("Codice Regione"),
            "provincia": cell("Codice Provincia (Storico)(1)"),
        })
    if len(out) < MIN_ISTAT_ROWS:
        raise SindaciError("Istat: troppi pochi comuni")
    if not source_date:
        raise SindaciError("Istat: data del foglio non trovata")
    return out, source_date


def istat_lookup(rows: list[dict[str, str]]) -> tuple[dict[tuple[str, str], dict[str, str]], dict[str, list[dict[str, str]]]]:
    by_key: dict[tuple[str, str], dict[str, str]] = {}
    by_prov: dict[str, list[dict[str, str]]] = {}
    for row in rows:
        key = (row["sigla"], row["normal"])
        if key in by_key:
            raise SindaciError(f"Istat: comune duplicato {key}")
        by_key[key] = row
        by_prov.setdefault(row["sigla"], []).append(row)
    return by_key, by_prov


def match_istat(
    record: dict[str, str],
    by_key: dict[tuple[str, str], dict[str, str]],
    by_prov: dict[str, list[dict[str, str]]],
) -> tuple[dict[str, str], str]:
    sigla = record["sigla_provincia"].strip().upper()
    name = normalise_name(record["denominazione_comune"])
    exact = by_key.get((sigla, name))
    if exact:
        return exact, "exact"
    candidates = by_prov.get(sigla, [])
    prefix = [
        item for item in candidates
        if len(name) >= 4 and len(item["normal"]) >= 4
        and (name.startswith(item["normal"]) or item["normal"].startswith(name))
    ]
    if len(prefix) == 1:
        return prefix[0], "prefix"
    scored = sorted(
        ((SequenceMatcher(None, name, item["normal"]).ratio(), item) for item in candidates),
        key=lambda pair: (-pair[0], pair[1]["istat"]),
    )
    if scored and scored[0][0] >= 0.92 and (len(scored) == 1 or scored[1][0] < scored[0][0]):
        return scored[0][1], "fuzzy"
    raise SindaciError(f"Istat: comune non trovato per {record['denominazione_comune']} ({sigla})")


def parse_lists(value: str) -> list[str]:
    parts = []
    for part in value.strip().split("|"):
        cleaned = part.strip()
        if not cleaned or "non pervenuta" in cleaned.lower():
            continue
        parts.append(cleaned)
    return parts


def build_dataset(
    anagrafe_payload: bytes,
    istat_payload: bytes,
    observed_at: str,
    mode: str,
) -> dict[str, Any]:
    mayors, updated, rows_read, duplicate_rows = parse_anagrafe(anagrafe_payload)
    istat_rows, istat_date = parse_istat(istat_payload)
    by_key, by_prov = istat_lookup(istat_rows)
    records = []
    counts = {name: 0 for name in CLASSIFICATIONS}
    counts[MISSING_LIST] = 0
    match_modes: dict[str, int] = {}
    for row in mayors:
        istat, matched_by = match_istat(row, by_key, by_prov)
        match_modes[matched_by] = match_modes.get(matched_by, 0) + 1
        lists = parse_lists(row["lista_appartenenza/collegamento"])
        classification, reason, parties = classify_lists(lists)
        counts[classification or MISSING_LIST] += 1
        records.append({
            "codiceIstat": istat["istat"],
            "codiceCatastale": istat["catastale"],
            "codiceElettorale": row["codice_regione"] + row["codice_provincia"] + row["codice_comune"],
            "codiceRegione": istat["regione"],
            "codiceProvincia": istat["provincia"],
            "siglaProvincia": row["sigla_provincia"].strip().upper(),
            "denominazioneComune": row["denominazione_comune"].strip(),
            "comuneIstat": istat["name"],
            "abbinamentoIstat": matched_by,
            "sindaco": {
                "nome": row["nome"].strip(),
                "cognome": row["cognome"].strip(),
                "dataElezione": row["data_elezione"].strip(),
                "dataEntrataInCarica": row["data_entrata_in_carica"].strip(),
            },
            "liste": lists,
            "listaOriginale": row["lista_appartenenza/collegamento"].strip(),
            "classificazione": classification,
            "classificazioneStato": classification or MISSING_LIST,
            "motivoClassificazione": reason,
            "partitiRiconosciuti": parties,
        })
    records.sort(key=lambda item: item["codiceIstat"])
    if len({r["codiceIstat"] for r in records}) != len(records):
        raise SindaciError("più sindaci associati allo stesso codice Istat")
    if sum(counts.values()) != len(records):
        raise SindaciError("conteggi di classificazione incoerenti")
    dataset = {
        "schemaVersion": 1,
        "datasetId": "sindaci-orientamento",
        "referenceDate": updated,
        "observedAt": observed_at,
        "sources": [
            {
                "id": "anagrafe-amministratori-locali",
                "holder": "Ministero dell'Interno – Dipartimento per gli Affari Interni e Territoriali",
                "url": ANAGRAFE_URL,
                "landingUrl": ANAGRAFE_LANDING,
                "bytes": len(anagrafe_payload),
                "sha256": sha256(anagrafe_payload),
                "referenceDate": updated,
                "license": "not-declared",
                "licenseNote": (
                    "La pagina open data non dichiara una licenza; le note legali del sito del Ministero "
                    "indicano CC BY 4.0 per i contenuti testuali e documentali. Dati personali di "
                    "amministratori pubblici nell'esercizio delle funzioni."
                ),
            },
            {
                "id": "istat-elenco-comuni",
                "holder": "Istat",
                "url": ISTAT_URL,
                "landingUrl": ISTAT_LANDING,
                "bytes": len(istat_payload),
                "sha256": sha256(istat_payload),
                "referenceDate": istat_date,
                "license": "not-declared",
                "licenseNote": "Solo per il collegamento codice Istat e codice catastale; verificare le condizioni Istat.",
            },
        ],
        "method": METODO,
        "modes": {"input": mode},
        "coverage": {
            "mayors": len(records),
            "municipalities": len(records),
            "rowsRead": rows_read,
            "duplicateRowsRemoved": duplicate_rows,
            "classification": counts,
            "istatMatch": match_modes,
            "withLists": sum(1 for r in records if r["liste"]),
            "withoutLists": sum(1 for r in records if not r["liste"]),
        },
        "records": records,
    }
    validate(dataset)
    return dataset


EXPECTED_RECORD_KEYS = {
    "codiceIstat", "codiceCatastale", "codiceElettorale", "codiceRegione", "codiceProvincia",
    "siglaProvincia", "denominazioneComune", "comuneIstat", "abbinamentoIstat", "sindaco",
    "liste", "listaOriginale", "classificazione", "classificazioneStato",
    "motivoClassificazione", "partitiRiconosciuti",
}
EXPECTED_MAYOR_KEYS = {"nome", "cognome", "dataElezione", "dataEntrataInCarica"}


def validate(dataset: dict[str, Any]) -> None:
    if dataset.get("schemaVersion") != 1 or dataset.get("datasetId") != "sindaci-orientamento":
        raise SindaciError("intestazione del dataset non valida")
    for field in ("referenceDate", "observedAt"):
        value = dataset.get(field)
        if not isinstance(value, str) or not re.fullmatch(r"\d{4}-\d{2}-\d{2}", value):
            raise SindaciError(f"{field} mancante o non valido")
    records = dataset.get("records") or []
    if not records:
        raise SindaciError("nessun record")
    ids = [record.get("codiceIstat") for record in records]
    if any(not value or not re.fullmatch(r"\d{6}", value) for value in ids) or len(set(ids)) != len(ids):
        raise SindaciError("codici Istat mancanti o duplicati")
    allowed = set(CLASSIFICATIONS)
    counts = {name: 0 for name in CLASSIFICATIONS}
    counts[MISSING_LIST] = 0
    for record in records:
        if set(record) - EXPECTED_RECORD_KEYS or EXPECTED_RECORD_KEYS - set(record):
            raise SindaciError("campi del record inattesi o mancanti")
        mayor = record.get("sindaco") or {}
        if not isinstance(mayor, dict) or set(mayor) != EXPECTED_MAYOR_KEYS:
            raise SindaciError("campi del sindaco inattesi o non minimizzati")
        original = record.get("listaOriginale")
        if not isinstance(original, str) or parse_lists(original) != record.get("liste"):
            raise SindaciError("liste e listaOriginale non coincidono")
        classification = record.get("classificazione")
        if classification is not None and classification not in allowed:
            raise SindaciError(f"classificazione inattesa: {classification}")
        if classification is None and record.get("classificazioneStato") != MISSING_LIST:
            raise SindaciError("classificazione nulla senza stato non-disponibile")
        if classification is not None and record.get("classificazioneStato") != classification:
            raise SindaciError("stato di classificazione incoerente")
        if classification is None and record.get("liste"):
            raise SindaciError("liste presenti ma classificazione nulla")
        if classification is not None and not record.get("liste"):
            raise SindaciError("classificazione senza liste")
        if record.get("classificazione") == "civica" and record.get("partitiRiconosciuti"):
            raise SindaciError("civica con partiti riconosciuti")
        expected_class, _, expected_parties = classify_lists(record.get("liste") or [])
        if expected_class != classification or expected_parties != record.get("partitiRiconosciuti"):
            raise SindaciError("classificazione incoerente con le liste e le regole")
        counts[classification or MISSING_LIST] += 1
    coverage = dataset.get("coverage", {})
    if coverage.get("classification") != counts or sum(counts.values()) != len(records):
        raise SindaciError("conteggi di copertura incoerenti")
    if coverage.get("mayors") != len(records):
        raise SindaciError("copertura sindaci incoerente")
    method = dataset.get("method", {})
    if not method.get("classificazione") or not method.get("limiti") or not method.get("regole"):
        raise SindaciError("metodo di classificazione assente")
    sources = dataset.get("sources") or []
    if {source.get("id") for source in sources} != {"anagrafe-amministratori-locali", "istat-elenco-comuni"}:
        raise SindaciError("fonti del dataset mancanti o inattese")
    for source in sources:
        if (
            not source.get("url", "").startswith("https://")
            or not source.get("license")
            or not isinstance(source.get("bytes"), int)
            or source["bytes"] <= 0
            or not re.fullmatch(r"[0-9a-f]{64}", source.get("sha256", ""))
            or not isinstance(source.get("referenceDate"), str)
            or not re.fullmatch(r"\d{4}-\d{2}-\d{2}", source["referenceDate"])
        ):
            raise SindaciError("fonte incompleta o non valida")


def serialize(dataset: dict[str, Any]) -> bytes:
    return (json.dumps(dataset, ensure_ascii=False, separators=(",", ":"), sort_keys=True) + "\n").encode("utf-8")


def fetch(url: str, destination: Path) -> bytes:
    request = urllib.request.Request(url, headers={"User-Agent": "DoveVannoINostriSoldi/0.2 source-verifier"})
    with urllib.request.urlopen(request, timeout=120) as response:
        if response.status != 200:
            raise SindaciError(f"HTTP inatteso {response.status} per {url}")
        payload = response.read()
    destination.parent.mkdir(parents=True, exist_ok=True)
    destination.write_bytes(payload)
    return payload


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--fetch", action="store_true")
    parser.add_argument("--input-dir", type=Path)
    parser.add_argument("--output", type=Path)
    parser.add_argument("--observed-at", default=date.today().isoformat())
    parser.add_argument("--check", type=Path)
    args = parser.parse_args()
    try:
        if args.check:
            payload = args.check.read_bytes()
            validate(json.loads(payload))
            print(f"sindaci-orientamento: valido ({len(payload)} byte, sha256 {sha256(payload)})")
            return 0
        if not args.output:
            raise SindaciError("--output è obbligatorio")
        output = args.output.resolve()
        root = ROOT.resolve()
        if output == root or root in output.parents:
            raise SindaciError("--output deve stare fuori dal repository")
        if args.fetch and args.input_dir:
            raise SindaciError("usa --fetch oppure --input-dir")
        if args.fetch:
            anagrafe_payload = fetch(ANAGRAFE_URL, CACHE_DIR / ANAGRAFE_FILE)
            istat_payload = fetch(ISTAT_URL, CACHE_DIR / ISTAT_FILE)
            mode = "fetch"
        elif args.input_dir:
            anagrafe_payload = (args.input_dir / ANAGRAFE_FILE).read_bytes()
            istat_payload = (args.input_dir / ISTAT_FILE).read_bytes()
            mode = "input-dir"
        else:
            raise SindaciError("usa --fetch oppure --input-dir")
        dataset = build_dataset(anagrafe_payload, istat_payload, args.observed_at, mode)
        body = serialize(dataset)
        args.output.parent.mkdir(parents=True, exist_ok=True)
        args.output.write_bytes(body)
        coverage = dataset["coverage"]
        print(
            f"sindaci-orientamento: {len(body)} byte, sha256 {sha256(body)}, "
            f"{coverage['mayors']} sindaci, classificazione {coverage['classification']}"
        )
        return 0
    except (SindaciError, OSError, KeyError, ValueError) as error:
        print(f"sindaci-orientamento: {error}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
