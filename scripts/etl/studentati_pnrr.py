"""Studentati PNRR (issue #971): ogni numero ricostruito da documenti ufficiali bloccati.

Legge gli artefatti dichiarati nella spec (byte e SHA-256 obbligatori), senza mai
eseguire il JavaScript del portale MUR: i file `interventi*.js` sono letterali di
dati e vengono convertiti in JSON con un parser testuale. Produce
`src/data/generated/studentati-pnrr.json` e, con `--write --code-sha`, la sua
ricevuta. Ogni controllo che non torna ferma la build (fail-closed).
"""

from __future__ import annotations

import argparse
import io
import json
import math
import re
import struct
import sys
import unicodedata
import zipfile
from collections import Counter, defaultdict
from hashlib import sha256 as _sha256
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[2]
DEFAULT_SPEC = ROOT / "scripts/etl/specs/studentati-pnrr.source.json"
DEFAULT_OUTPUT = ROOT / "src/data/generated/studentati-pnrr.json"
DEFAULT_RECEIPT = ROOT / "src/data/generated/studentati-pnrr.receipt.json"

STATES = ("posti-disponibili", "ultimazione-lavori", "atto-obbligo")
L338_STATES = ("completato", "in-realizzazione", "da-avviare")
MEASURES = ("D.M. 481/2024", "AV026")
# Regioni del Mezzogiorno secondo il D.M. 481/2024 e l'Avviso CDP (riserva del 40%).
SOUTH = {"Abruzzo", "Molise", "Campania", "Puglia", "Basilicata", "Calabria", "Sicilia", "Sardegna"}
# Soglie dei bandi: D.M. 481/2024 art. 5, c. 1, lett. d (20 posti); Avviso CDP art. 6, c. 1, lett. d (18 posti).
MIN_BEDS = {"D.M. 481/2024": 20, "AV026": 18}
# Il bando chiede che l'immobile sia "agevolmente raggiungibile": la soglia di 10 km in linea d'aria è quella di Svimez.
FAR_KM = 10.0
# Nomi dell'Allegato B che non coincidono con il Comune capoluogo ISTAT 2026.
ALLB_REFERENCE = {
    "Forlì-Cesena": ["Forlì", "Cesena"],
    "Monza e della Brianza": ["Monza"],
    "Pesaro e Urbino": ["Pesaro"],
    "Olbia-Tempio": ["Olbia", "Tempio Pausania"],
    "Barletta-Andria-Trani": ["Barletta", "Andria", "Trani"],
    "Carbonia-Iglesias": ["Carbonia", "Iglesias"],
    "Reggio Emilia": ["Reggio nell'Emilia"],
    "Caltanisetta": ["Caltanissetta"],
    "Massa-Carrara": ["Massa", "Carrara"],
    "Bolzano": ["Bolzano/Bozen"],
    "Reggio Calabria": ["Reggio di Calabria"],
}
# Territori dell'Allegato B uniti alla provincia del portale MUR (stesso perimetro di Svimez).
ALLB_GROUP = {
    "Cassino": "Frosinone",
    "Urbino": "Pesaro e Urbino",
    "Olbia-Tempio": "Sassari",
    "Carbonia-Iglesias": "Cagliari",
    "Caltanisetta": "Caltanissetta",
}
PORTAL_PROVINCE = {"Reggio nell'Emilia": "Reggio Emilia"}
PORTAL_COMUNE = {"Mestre": "Venezia", "Reggio Emilia": "Reggio nell'Emilia", "Arcavacata Di Rende": "Rende"}  # frazioni e località indicate dal portale MUR
# Parole che identificano un ente pubblico o di diritto allo studio nel campo `ente` del portale.
PUBLIC_PATTERNS = re.compile(
    r"\b(UNIVERSIT|POLITECNIC|ATENEO|COMUNE DI|REGIONE|PROVINCIA|ERSU|ADISU|ADSU|DISCO|EDISU|ESU\b|ER\.?GO|ARDSU|ARDIS|LAZIODISCO|"
    r"DIRITTO ALLO STUDIO|AZIENDA REGIONALE|AGENZIA REGIONALE|CONSERVATORIO|ACCADEMIA DI BELLE ARTI|SCUOLA NORMALE|SCUOLA SUPERIORE|AZIENDA TERRITORIALE|ATER\b|IACP\b|ALER\b|ACER\b)",
    re.I,
)
LEGAL_FORM = re.compile(
    r"(S\.?\s?R\.?\s?L|S\.?\s?P\.?\s?A|S\.?\s?A\.?\s?S|S\.?\s?N\.?\s?C|S\.?\s?C\.?\s?A\.?\s?R\.?\s?L|SOCIET|COOPERATIV|FONDAZIONE|ASSOCIAZIONE|CONSORZIO|"
    r"ENTE\b|ISTITUTO|UNIVERSIT|POLITECNIC|COMUNE|REGIONE|AZIENDA|BANCA|IMMOBILIAR|GROUP|HOLDING|HOTEL|RESIDENCE|CAMPUS|COLLEGIO|CONGREGAZIONE|"
    r"DIOCESI|PARROCCHIA|PROVINCIA|ORDINE|OPERA|SCPA|SPA\b|SRL|SRLS|SAS\b|SNC\b|LTD|GMBH|INC\b|EREDI|& C|&C|\bC\.|SOC\.|S\.S\.|SS\b|ONLUS|APS\b|ETS\b|"
    r"ERSU|ADISU|ADSU|DISCO|EDISU|ESU\b|ERGO|ARDSU|ARDIS|ATER|IACP|ALER|ACER|FONDO|INVEST|REAL ESTATE|SERVIZI|SERVICE|PROPERTY|DEVELOPMENT|MANAGEMENT|LIVING|HOUSING)",
    re.I,
)


INTERVENTION_COLUMNS = (
    "codice", "misura", "nome", "comune", "proCom", "provincia", "regione", "posti", "stato", "ente", "entePubblico",
    "capoluogo", "kmCapoluogo", "capoluogoVicino", "contributo", "finanziamentoPnrr", "pagatoPnrr", "inRegis",
)


class StudentatiError(Exception):
    pass


def sha256(payload: bytes) -> str:
    return _sha256(payload).hexdigest()


def norm(text: str) -> str:
    return re.sub(r"[^a-z]", "", unicodedata.normalize("NFKD", text).encode("ascii", "ignore").decode().lower())


def compact(text: str) -> str:
    return re.sub(r"\s+", " ", text).strip()


def euro(text: str) -> float:
    return float(text.replace(".", "").replace(",", "."))


# ---------------------------------------------------------------------------
# Artefatti bloccati
# ---------------------------------------------------------------------------


class Artefacts:
    def __init__(self, spec: dict[str, Any], root: Path):
        self.entries = spec["artefacts"]
        self.root = root
        self._pdf: dict[str, list[str]] = {}

    def raw(self, key: str) -> bytes:
        if key not in self.entries:
            raise StudentatiError(f"artefatto {key} non dichiarato nella spec")
        entry = self.entries[key]
        path = self.root / entry["path"]
        try:
            payload = path.read_bytes()
        except FileNotFoundError as error:
            raise StudentatiError(f"{key}: file assente ({entry['path']}); scaricarlo da {entry['url']}") from error
        if len(payload) != entry["bytes"]:
            raise StudentatiError(f"{key}: {len(payload)} byte invece di {entry['bytes']}")
        if sha256(payload) != entry["sha256"]:
            raise StudentatiError(f"{key}: SHA-256 diverso dal source lock")
        return payload

    def pages(self, key: str) -> list[str]:
        if key not in self._pdf:
            from pypdf import PdfReader

            reader = PdfReader(io.BytesIO(self.raw(key)))
            self._pdf[key] = [page.extract_text() or "" for page in reader.pages]
        return self._pdf[key]


# ---------------------------------------------------------------------------
# Portale MUR: letterali JavaScript convertiti in JSON senza eseguirli
# ---------------------------------------------------------------------------


def js_object(source: str, name: str) -> Any:
    match = re.search(r"window\." + re.escape(name) + r"\s*=\s*\{", source)
    if not match:
        raise StudentatiError(f"portale MUR: variabile {name} assente")
    start = match.end() - 1
    depth, index, quote = 0, start, None
    while index < len(source):
        char = source[index]
        if quote:
            if char == "\\":
                index += 1
            elif char == quote:
                quote = None
        elif char in "\"'":
            quote = char
        elif char in "{[":
            depth += 1
        elif char in "}]":
            depth -= 1
            if depth == 0:
                break
        index += 1
    body = source[start : index + 1]
    parts = re.split(r'("(?:[^"\\]|\\.)*")', body)
    for i in range(0, len(parts), 2):
        if "'" in parts[i]:
            raise StudentatiError("portale MUR: stringhe tra apici singoli non previste")
        parts[i] = re.sub(r"([{,]\s*)([A-Za-z_]\w*)\s*:", r'\1"\2":', parts[i])
        parts[i] = re.sub(r",(\s*[}\]])", r"\1", parts[i])
        if re.search(r"[()=;]|=>|\bfunction\b", parts[i]):
            raise StudentatiError("portale MUR: il file non è un letterale di soli dati")
    return json.loads("".join(parts))


# Virgolette Windows-1252 rimaste come caratteri di controllo C1 nel file del portale.
C1_QUOTES = str.maketrans({"\x91": "‘", "\x92": "’", "\x93": "“", "\x94": "”"})


def clean(row: dict[str, Any]) -> dict[str, Any]:
    """Testi su una riga: il portale contiene a capo, spazi doppi e virgolette C1 nei nomi."""
    out = {k: compact(v.translate(C1_QUOTES)) if isinstance(v, str) else v for k, v in row.items()}
    for key in ("nome", "ente", "comune"):
        if isinstance(out.get(key), str) and re.search(r"[\x00-\x1f\x7f-\x9f]", out[key]):
            raise StudentatiError(f"portale MUR: carattere di controllo in {key} di {out.get('codice')}")
    return out


def header_count(source: str, label: str) -> int:
    match = re.search(r"(\d+) interventi" + label, source)
    if not match:
        raise StudentatiError("portale MUR: intestazione con il numero di interventi assente")
    return int(match.group(1))


def load_portal(art: Artefacts) -> tuple[list[dict[str, Any]], list[dict[str, Any]], dict[str, str]]:
    pnrr_src = art.raw("mur_pnrr").decode("utf-8")
    l338_src = art.raw("mur_l338").decode("utf-8")
    pnrr = [clean(dict(x, regione=r)) for r, v in js_object(pnrr_src, "DATI_REGIONI_PNRR").items() for x in v["elenco"]]
    l338 = [clean(dict(x, regione=r)) for r, v in js_object(l338_src, "DATI_REGIONI").items() for x in v["elenco"]]
    if len(pnrr) != header_count(pnrr_src, r" \(D\.M\. 481/2024 e AV026\)"):
        raise StudentatiError("portale MUR: interventi PNRR diversi dall'intestazione del file")
    if len(l338) != header_count(l338_src, r" ammessi"):
        raise StudentatiError("portale MUR: interventi L. 338 diversi dall'intestazione del file")
    for x in pnrr:
        if x["stato"] not in STATES or x["misura"] not in MEASURES or not isinstance(x["posti"], int) or x["posti"] <= 0:
            raise StudentatiError(f"portale MUR: intervento {x.get('codice')} con stato, misura o posti non validi")
        prefix = "DM481/" if x["misura"] == "D.M. 481/2024" else "AV026/"
        if not re.fullmatch(re.escape(prefix) + r"\d{6}", x["codice"]):
            raise StudentatiError(f"portale MUR: codice {x['codice']} non coerente con la misura")
    if len({x["codice"] for x in pnrr}) != len(pnrr):
        raise StudentatiError("portale MUR: codici PNRR duplicati")
    for x in l338:
        # Il portale riporta 0 posti per alcuni interventi L. 338 (es. ristrutturazioni senza posti nuovi): ammessi ma contati a parte.
        if x["stato"] not in L338_STATES or not isinstance(x["posti"], int) or x["posti"] < 0:
            raise StudentatiError(f"portale MUR: intervento L. 338 {x.get('codice')} non valido")
    dates = {
        "pnrr": re.search(r"·\s*(\d{4}-\d{2}-\d{2})", pnrr_src).group(1),
        "l338": re.search(r"·\s*(\d{4}-\d{2}-\d{2})", l338_src).group(1),
    }
    return pnrr, l338, dates


# ---------------------------------------------------------------------------
# ISTAT: confini comunali 01/01/2026 (UTM 32N), lettura shapefile senza dipendenze
# ---------------------------------------------------------------------------


def read_dbf(payload: bytes) -> list[dict[str, Any]]:
    records, header_len, record_len = struct.unpack("<xxxxIHH", payload[:12])
    fields, pos = [], 32
    while payload[pos] != 0x0D:
        name = payload[pos : pos + 11].split(b"\0")[0].decode("ascii")
        ftype, flen = chr(payload[pos + 11]), payload[pos + 16]
        fields.append((name, ftype, flen))
        pos += 32
    rows = []
    for r in range(records):
        offset = header_len + r * record_len + 1
        row = {}
        for name, ftype, flen in fields:
            raw = payload[offset : offset + flen]
            offset += flen
            text = raw.decode("utf-8", errors="strict").strip()
            row[name] = (int(float(text)) if text else None) if ftype == "N" and "." not in text else (float(text) if ftype in "NF" and text else text)
        rows.append(row)
    return rows


def read_shp_centroids(payload: bytes) -> list[tuple[float, float]]:
    out, pos = [], 100
    while pos < len(payload):
        _, length = struct.unpack(">ii", payload[pos : pos + 8])
        content = payload[pos + 8 : pos + 8 + length * 2]
        pos += 8 + length * 2
        shape_type = struct.unpack("<i", content[:4])[0]
        if shape_type != 5:
            raise StudentatiError("ISTAT: geometria non poligonale")
        num_parts, num_points = struct.unpack("<ii", content[36:44])
        parts = list(struct.unpack(f"<{num_parts}i", content[44 : 44 + 4 * num_parts])) + [num_points]
        base = 44 + 4 * num_parts
        pts = struct.unpack(f"<{2 * num_points}d", content[base : base + 16 * num_points])
        area = cx = cy = 0.0
        for p in range(num_parts):
            ring = [(pts[2 * i], pts[2 * i + 1]) for i in range(parts[p], parts[p + 1])]
            for (x0, y0), (x1, y1) in zip(ring, ring[1:]):
                cross = x0 * y1 - x1 * y0
                area += cross
                cx += (x0 + x1) * cross
                cy += (y0 + y1) * cross
        # Anelli esterni in senso orario (area negativa nello shapefile) e buchi antiorari: la somma pesata dà il baricentro.
        if area == 0:
            raise StudentatiError("ISTAT: poligono con area nulla")
        out.append((cx / (3 * area), cy / (3 * area)))
    return out


def load_comuni(art: Artefacts) -> list[dict[str, Any]]:
    with zipfile.ZipFile(io.BytesIO(art.raw("istat_confini"))) as archive:
        base = "Com01012026_g/Com01012026_g_WGS84"
        prj = archive.read(base + ".prj").decode("ascii")
        if "UTM_Zone_32N" not in prj:
            raise StudentatiError("ISTAT: proiezione diversa da UTM 32N")
        rows = read_dbf(archive.read(base + ".dbf"))
        centroids = read_shp_centroids(archive.read(base + ".shp"))
    if len(rows) != len(centroids) or len(rows) < 7800:
        raise StudentatiError("ISTAT: numero di Comuni inatteso")
    return [
        {"pro_com": r["PRO_COM_T"], "name": r["COMUNE"], "uts": r["COD_UTS"], "capoluogo": r["CC_UTS"] == 1, "x": c[0], "y": c[1]}
        for r, c in zip(rows, centroids)
    ]


class Comuni:
    def __init__(self, rows: list[dict[str, Any]]):
        self.rows = rows
        self.by_name: dict[str, list[int]] = defaultdict(list)
        for i, row in enumerate(rows):
            # I nomi bilingui (Bolzano/Bozen) si trovano anche con la sola grafia italiana.
            for key in {norm(row["name"]), norm(row["name"].split("/")[0])}:
                self.by_name[key].append(i)

    def one(self, name: str, prefer_capoluogo: bool = False) -> int:
        found = self.by_name.get(norm(name), [])
        if len(found) > 1:
            # Omonimi senza accenti (Paternò e Paterno): vince la grafia esatta.
            exact = [i for i in found if self.rows[i]["name"].casefold() == name.casefold()]
            found = exact or found
        if prefer_capoluogo:
            found = [i for i in found if self.rows[i]["capoluogo"]] or found
        if len(found) != 1:
            raise StudentatiError(f"ISTAT: Comune {name!r} non univoco ({len(found)} corrispondenze)")
        return found[0]

    def km(self, a: int, b: int) -> float:
        ra, rb = self.rows[a], self.rows[b]
        return math.hypot(ra["x"] - rb["x"], ra["y"] - rb["y"]) / 1000


# ---------------------------------------------------------------------------
# Allegato B al D.M. 481/2024: fabbisogno per territorio (a.a. 2021/22)
# ---------------------------------------------------------------------------


def load_allegato_b(art: Artefacts) -> list[dict[str, Any]]:
    return parse_allegato_b("\n".join(art.pages("mur_allegato_b")))


def parse_allegato_b(text: str, expected: int = 108) -> list[dict[str, Any]]:
    if "Fabbisogno di posti letto in residenze per studenti" not in text or "copertura fuorisede al" not in compact(text):
        raise StudentatiError("Allegato B: intestazione non riconosciuta")
    rows = []
    for line in text.splitlines():
        match = re.match(r"^(.+?)\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)\s+([\d.]+|n\.d\.)\s*$", line.strip())
        if not match:
            continue
        number = lambda s: None if s == "n.d." else int(s.replace(".", ""))  # noqa: E731
        name = re.sub(r"\s*-\s*", "-", re.sub(r"\s+", " ", match.group(1)))
        offerta, fuori, scoperti, gap = (number(match.group(i)) for i in range(2, 6))
        if fuori - offerta != scoperti:
            raise StudentatiError(f"Allegato B: {name}, fuori sede meno offerta diverso dai non coperti")
        formula = max(0, round(0.2 * fuori - offerta))
        rows.append(
            {
                "territorio": name,
                "offerta": offerta,
                "fuoriSede": fuori,
                "nonCoperti": scoperti,
                "fabbisogno": gap,
                "fabbisognoFormula": formula if gap is not None else None,
            }
        )
    if len(rows) != expected or len({r["territorio"] for r in rows}) != expected:
        raise StudentatiError(f"Allegato B: {len(rows)} territori invece di {expected}")
    return rows


# ---------------------------------------------------------------------------
# Elenco CDP AV026 (26/08/2026): importi concessi per CLP
# ---------------------------------------------------------------------------


def load_cdp(art: Artefacts) -> dict[str, dict[str, Any]]:
    return parse_cdp(compact("\n".join(art.pages("cdp_elenco"))))


def parse_cdp(flat: str) -> dict[str, dict[str, Any]]:
    if "Elenco interventi ammessi al contributo" not in flat:
        raise StudentatiError("Elenco CDP: titolo non riconosciuto")
    pattern = re.compile(r"(AV026/\d{6})(?: (Centro - Nord|Mezzogiorno) ([A-ZÀ-Ü' \-]+?))? ([\d.]+,\d{2})(?: €)? (\d+)\b")
    rows: dict[str, dict[str, Any]] = {}
    for match in pattern.finditer(flat):
        clp, area, region, amount, beds = match.groups()
        if clp in rows:
            raise StudentatiError(f"Elenco CDP: {clp} ripetuto")
        rows[clp] = {"importo": euro(amount), "posti": int(beds), "area": area}
    if set(rows) != set(re.findall(r"AV026/\d{6}", flat)):
        raise StudentatiError("Elenco CDP: CLP non letti")
    return rows


# ---------------------------------------------------------------------------
# ReGiS (Italia Domani) tramite il catalogo DVNS: finanziamenti e pagamenti
# ---------------------------------------------------------------------------


def load_regis(art: Artefacts, key: str, measure: str) -> dict[str, Any]:
    data = json.loads(art.raw(key))
    first = data["first"]
    if first["dataset"]["id"] != "pnrr-progetti" or first["filters"].get("measure") != measure:
        raise StudentatiError(f"ReGiS {measure}: filtro o dataset inattesi")
    if len(data["rows"]) != first["matchedRows"]:
        raise StudentatiError(f"ReGiS {measure}: righe mancanti")
    pay = {p["sourceRow"]: p for page in data["payments"] for p in page}
    num = lambda s: float(s.replace(",", ".")) if s else None  # noqa: E731
    rows = []
    for row in data["rows"]:
        c = row["cells"]
        if not c["Codice Univoco Misura"].startswith(measure):
            raise StudentatiError(f"ReGiS {measure}: riga di un'altra misura")
        clp = re.search(r"(DM481|AV026)/\d{6}", c["Codice Locale Progetto"] + " " + c["Titolo Progetto"])
        p = pay.get(row["sourceRow"], {})
        rows.append(
            {
                "cup": c["CUP"],
                "clp": clp.group() if clp else None,
                "finanziamentoPnrr": num(c["Finanziamento PNRR"]),
                "pagatoPnrr": num(p.get("paymentPnrr")),
                "stato": c["Stato Avanzamento Progetto"],
                "estrazione": c["Data di Estrazione"],
            }
        )
    summary = first["paymentSummary"]
    if abs(sum(r["finanziamentoPnrr"] or 0 for r in rows) - num(summary["fundingPnrr"])) > 0.5:
        raise StudentatiError(f"ReGiS {measure}: somma dei finanziamenti diversa dal riepilogo")
    paid = sum(r["pagatoPnrr"] or 0 for r in rows)
    if summary["paymentPnrr"] is not None and abs(paid - num(summary["paymentPnrr"])) > 0.5:
        raise StudentatiError(f"ReGiS {measure}: somma dei pagamenti diversa dal riepilogo")
    return {"rows": rows, "referenceDate": first["referenceDate"], "paymentSource": first.get("paymentSource")}


# ---------------------------------------------------------------------------
# Regole citate testualmente dai bandi
# ---------------------------------------------------------------------------


def check_quotes(spec: dict[str, Any], art: Artefacts) -> list[dict[str, Any]]:
    out = []
    for rule in spec["rules"]:
        pages = art.pages(rule["artefact"])
        if not 1 <= rule["page"] <= len(pages):
            raise StudentatiError(f"regola {rule['id']}: pagina {rule['page']} assente")
        if compact(rule["quote"]) not in compact(pages[rule["page"] - 1]):
            raise StudentatiError(f"regola {rule['id']}: citazione non trovata a pagina {rule['page']}")
        out.append({k: rule[k] for k in ("id", "label", "artefact", "page", "quote")})
    return out


# ---------------------------------------------------------------------------
# Analisi
# ---------------------------------------------------------------------------


def public_entity(name: str) -> bool:
    return bool(PUBLIC_PATTERNS.search(name or ""))


def entity_label(name: str | None) -> str | None:
    """Il nome di chi realizza l'intervento, salvo quando sembra una persona fisica."""
    if not name:
        return None
    return name if LEGAL_FORM.search(name) else None


def entity_key(name: str) -> str:
    text = unicodedata.normalize("NFKD", name).encode("ascii", "ignore").decode().upper()
    text = re.sub(r"[^A-Z0-9 ]", " ", text)
    text = re.sub(r"\b(S ?R ?L ?S?|S ?P ?A|S ?A ?S|S ?N ?C|SOCIETA|A|RESPONSABILITA|LIMITATA|SEMPLIFICATA|UNIPERSONALE|PER|AZIONI)\b", " ", text)
    return re.sub(r"\s+", " ", text).strip()


def share(part: float, whole: float) -> float:
    return round(part / whole, 6) if whole else 0.0


def build(spec: dict[str, Any], root: Path = ROOT) -> dict[str, Any]:
    art = Artefacts(spec, root)
    pnrr, l338, portal_dates = load_portal(art)
    comuni = Comuni(load_comuni(art))
    allb = load_allegato_b(art)
    cdp = load_cdp(art)
    regis = load_regis(art, "regis_r107", "M4C1R1.07")
    regis_i5 = load_regis(art, "regis_i5", "M4C1I5.01")
    rules = check_quotes(spec, art)

    # Comuni di riferimento: capoluoghi dei territori dell'Allegato B con studenti fuori sede.
    references: list[tuple[str, int]] = []
    for row in allb:
        if not row["fuoriSede"]:
            continue
        for name in ALLB_REFERENCE.get(row["territorio"], [row["territorio"]]):
            references.append((row["territorio"], comuni.one(name, prefer_capoluogo=True)))
    reference_ids = {i for _, i in references}

    # Interventi PNRR
    by_clp_regis = {r["clp"]: r for r in regis["rows"] if r["clp"]}
    interventions = []
    for x in pnrr:
        ci = comuni.one(PORTAL_COMUNE.get(x["comune"], x["comune"]))
        nearest = min(((comuni.km(ci, j), t, j) for t, j in references), key=lambda v: v[0])
        r = by_clp_regis.get(x["codice"])
        c = cdp.get(x["codice"])
        if x["misura"] == "AV026" and c is None:
            raise StudentatiError(f"{x['codice']}: assente dall'elenco CDP")
        if c is not None and c["posti"] != x["posti"]:
            raise StudentatiError(f"{x['codice']}: posti diversi tra portale MUR e elenco CDP")
        interventions.append(
            {
                "codice": x["codice"],
                "misura": "DM481" if x["misura"] == "D.M. 481/2024" else "AV026",
                "nome": x["nome"],
                "comune": comuni.rows[ci]["name"],
                "proCom": comuni.rows[ci]["pro_com"],
                "provincia": PORTAL_PROVINCE.get(x["provincia"], x["provincia"]),
                "regione": x["regione"],
                "mezzogiorno": x["regione"] in SOUTH,
                "posti": x["posti"],
                "stato": x["stato"],
                "ente": entity_label(x.get("ente")),
                "entePubblico": public_entity(x.get("ente") or ""),
                "capoluogo": ci in reference_ids,
                "kmCapoluogo": round(nearest[0], 1),
                "capoluogoVicino": comuni.rows[nearest[2]]["name"],
                "contributo": round(c["importo"], 2) if c else None,
                "finanziamentoPnrr": r["finanziamentoPnrr"] if r else None,
                "pagatoPnrr": r["pagatoPnrr"] if r else None,
                "inRegis": r is not None,
            }
        )
    interventions.sort(key=lambda v: (-v["posti"], v["codice"]))

    total = sum(x["posti"] for x in interventions)
    by_state = {s: sum(x["posti"] for x in interventions if x["stato"] == s) for s in STATES}
    by_state_n = {s: sum(1 for x in interventions if x["stato"] == s) for s in STATES}
    by_measure = {
        m: {
            "interventi": sum(1 for x in interventions if x["misura"] == m),
            "posti": sum(x["posti"] for x in interventions if x["misura"] == m),
            "stati": {s: sum(x["posti"] for x in interventions if x["misura"] == m and x["stato"] == s) for s in STATES},
        }
        for m in ("DM481", "AV026")
    }

    # Distanza dal capoluogo (criterio del bando) e Comuni fuori dai capoluoghi
    def band(lo: float, hi: float | None) -> dict[str, int]:
        rows = [x for x in interventions if x["kmCapoluogo"] >= lo and (hi is None or x["kmCapoluogo"] < hi)]
        return {"da": lo, "a": hi, "interventi": len(rows), "posti": sum(x["posti"] for x in rows), "comuni": len({x["proCom"] for x in rows})}

    distance = {
        "fasce": [band(0, 0.001), band(0.001, 5), band(5, 10), band(10, 20), band(20, None)],
        "nelCapoluogo": {"interventi": sum(1 for x in interventions if x["capoluogo"]), "posti": sum(x["posti"] for x in interventions if x["capoluogo"])},
        "lontani": {"interventi": sum(1 for x in interventions if x["kmCapoluogo"] >= FAR_KM), "posti": sum(x["posti"] for x in interventions if x["kmCapoluogo"] >= FAR_KM)},
    }
    far = defaultdict(lambda: {"posti": 0, "interventi": 0})
    for x in interventions:
        if x["kmCapoluogo"] >= FAR_KM:
            f = far[x["proCom"]]
            f.update(comune=x["comune"], provincia=x["provincia"], km=x["kmCapoluogo"], capoluogo=x["capoluogoVicino"])
            f["posti"] += x["posti"]
            f["interventi"] += 1
            f.setdefault("stati", Counter())[x["stato"]] += x["posti"]
    far_rows = sorted(({**v, "stati": dict(v["stati"])} for v in far.values()), key=lambda v: (-v["posti"], v["comune"]))
    distance["comuniLontani"] = far_rows

    # Fabbisogno: Allegato B contro posti PNRR, territorio per territorio
    groups: dict[str, dict[str, Any]] = {}
    for row in allb:
        key = ALLB_GROUP.get(row["territorio"], row["territorio"])
        g = groups.setdefault(key, {"territorio": key, "parti": [], "offerta": 0, "fuoriSede": 0, "fabbisogno": 0, "fabbisognoFormula": 0, "nd": False})
        g["parti"].append(row["territorio"])
        g["offerta"] += row["offerta"]
        g["fuoriSede"] += row["fuoriSede"]
        if row["fabbisogno"] is None:
            g["nd"] = True
        else:
            g["fabbisogno"] += row["fabbisogno"]
            g["fabbisognoFormula"] += row["fabbisognoFormula"]
    beds_by_province = Counter()
    for x in interventions:
        beds_by_province[x["provincia"]] += x["posti"]
    unmatched = set(beds_by_province) - set(groups)
    territories = []
    for key, g in groups.items():
        new = beds_by_province.get(key, 0)
        after = g["offerta"] + new
        territories.append(
            {
                "territorio": key,
                "parti": g["parti"],
                "fuoriSede": g["fuoriSede"],
                "offerta": g["offerta"],
                "fabbisogno": None if g["nd"] else g["fabbisogno"],
                "fabbisognoFormula": None if g["nd"] else g["fabbisognoFormula"],
                "postiPnrr": new,
                "coperturaPrima": share(g["offerta"], g["fuoriSede"]) if g["fuoriSede"] else None,
                "coperturaDopo": share(after, g["fuoriSede"]) if g["fuoriSede"] else None,
                "oltre20": max(0, after - math.ceil(0.2 * g["fuoriSede"])) if g["fuoriSede"] else new,
            }
        )
    for name in sorted(unmatched):
        territories.append(
            {"territorio": name, "parti": [], "fuoriSede": 0, "offerta": 0, "fabbisogno": None, "fabbisognoFormula": None,
             "postiPnrr": beds_by_province[name], "coperturaPrima": None, "coperturaDopo": None, "oltre20": beds_by_province[name]}
        )
    territories.sort(key=lambda t: (-(t["postiPnrr"]), t["territorio"]))
    if sum(t["postiPnrr"] for t in territories) != total:
        raise StudentatiError("fabbisogno: posti PNRR non tutti assegnati a un territorio")
    allb_totals = {
        "fuoriSede": sum(r["fuoriSede"] for r in allb),
        "offerta": sum(r["offerta"] for r in allb),
        "fabbisogno": sum(r["fabbisogno"] or 0 for r in allb),
        "fabbisognoFormula": sum(r["fabbisognoFormula"] or 0 for r in allb),
        "incoerenti": [r for r in allb if r["fabbisogno"] is not None and r["fabbisogno"] != r["fabbisognoFormula"]],
    }

    # Gestori
    owners: dict[str, dict[str, Any]] = {}
    for raw in pnrr:
        name = raw.get("ente") or ""
        key = entity_key(name)
        o = owners.setdefault(key, {"nome": entity_label(name), "posti": 0, "interventi": 0, "pubblico": public_entity(name)})
        o["posti"] += raw["posti"]
        o["interventi"] += 1
    ranked = sorted(owners.values(), key=lambda o: (-o["posti"], o["nome"] or ""))
    top = lambda n: sum(o["posti"] for o in ranked[:n])  # noqa: E731
    public_beds = sum(x["posti"] for x in interventions if x["entePubblico"])
    managers = {
        "enti": len(ranked),
        "top10": top(10),
        "top20": top(20),
        "unIntervento": sum(1 for o in ranked if o["interventi"] == 1),
        "postiPubblici": public_beds,
        "primi": [o for o in ranked[:15] if o["nome"]],
    }

    # Sotto soglia minima di posti
    below = [x for x in interventions if x["posti"] < MIN_BEDS["D.M. 481/2024" if x["misura"] == "DM481" else "AV026"]]

    # L. 338/2000 a confronto
    l338_total = sum(x["posti"] for x in l338)
    l338_summary = {
        "interventi": len(l338),
        "senzaPosti": sum(1 for x in l338 if x["posti"] == 0),
        "posti": l338_total,
        "stati": {s: sum(x["posti"] for x in l338 if x["stato"] == s) for s in L338_STATES},
        "bandi": {b: sum(x["posti"] for x in l338 if x["bando"] == b) for b in sorted({x["bando"] for x in l338})},
        "mezzogiorno": sum(x["posti"] for x in l338 if x["regione"] in SOUTH),
        "postiPubblici": sum(x["posti"] for x in l338 if public_entity(x.get("ente") or "")),
        "capoluogo": 0,
        "lontani": 0,
    }
    for x in l338:
        ci = comuni.one(PORTAL_COMUNE.get(x["comune"], x["comune"]))
        km = min(comuni.km(ci, j) for _, j in references)
        if ci in reference_ids:
            l338_summary["capoluogo"] += x["posti"]
        if km >= FAR_KM:
            l338_summary["lontani"] += x["posti"]

    # Soldi: contributi CDP e ReGiS
    regis_rows = regis["rows"]
    portal_clp = {x["codice"] for x in interventions}
    regis_clp = {r["clp"] for r in regis_rows if r["clp"]}
    money = {
        "cdp": {
            "interventi": len(cdp),
            "posti": sum(c["posti"] for c in cdp.values()),
            "importo": round(sum(c["importo"] for c in cdp.values()), 2),
            "perPosto": dict(Counter(f"{c['importo'] / c['posti']:.2f}" for c in cdp.values()).most_common()),
        },
        "regisR107": {
            "righe": len(regis_rows),
            "conClpDm481": len([r for r in regis_rows if r["clp"] and r["clp"].startswith("DM481/")]),
            "senzaClp": len([r for r in regis_rows if not r["clp"]]),
            "finanziamentoPnrr": round(sum(r["finanziamentoPnrr"] or 0 for r in regis_rows), 2),
            "pagatoPnrr": round(sum(r["pagatoPnrr"] or 0 for r in regis_rows), 2),
            "conPagamento": sum(1 for r in regis_rows if r["pagatoPnrr"]),
            "conclusi": sum(1 for r in regis_rows if r["stato"] == "Concluso"),
            "clpNelPortale": len(regis_clp & portal_clp),
            "clpNonNelPortale": len(regis_clp - portal_clp),
            "portaleDm481NonInRegis": len({x["codice"] for x in interventions if x["misura"] == "DM481"} - regis_clp),
            "dataEstrazione": regis_rows[0]["estrazione"],
        },
        "regisI5": {
            "righe": len(regis_i5["rows"]),
            "finanziamentoPnrr": round(sum(r["finanziamentoPnrr"] or 0 for r in regis_i5["rows"]), 2),
            "pagatoPnrr": round(sum(r["pagatoPnrr"] or 0 for r in regis_i5["rows"]), 2),
            "conPagamento": sum(1 for r in regis_i5["rows"] if r["pagatoPnrr"]),
        },
    }

    # Territorio
    by_region = Counter()
    for x in interventions:
        by_region[x["regione"]] += x["posti"]
    south = sum(x["posti"] for x in interventions if x["mezzogiorno"])

    summary = {
        "interventi": len(interventions),
        "posti": total,
        "stati": by_state,
        "statiInterventi": by_state_n,
        "misure": by_measure,
        "mezzogiorno": south,
        "regioni": dict(sorted(by_region.items(), key=lambda kv: -kv[1])),
        "comuni": len({x["proCom"] for x in interventions}),
        "sottoSoglia": {"interventi": len(below), "posti": sum(x["posti"] for x in below)},
        "dimensione": {
            "mediana": sorted(x["posti"] for x in interventions)[len(interventions) // 2],
            "almeno200": sum(1 for x in interventions if x["posti"] >= 200),
            "postiAlmeno200": sum(x["posti"] for x in interventions if x["posti"] >= 200),
        },
    }

    run_checks(spec["checks"], {"summary": summary, "distance": distance, "money": money, "allb": allb_totals, "l338": l338_summary, "managers": managers})

    sources = [
        {"id": key, **{k: v for k, v in entry.items() if k != "path"}}
        for key, entry in spec["artefacts"].items()
    ]
    return {
        "schemaVersion": 1,
        "version": spec["version"],
        "observedAt": spec["observedAt"],
        "portalDates": portal_dates,
        "regisReferenceDate": regis["referenceDate"],
        "sources": sources,
        "rules": rules,
        "summary": summary,
        "distance": distance,
        "territories": territories,
        "allegatoB": allb_totals,
        "managers": managers,
        "money": money,
        "l338": l338_summary,
        # Colonnare: stessi campi per ogni intervento, senza ripetere le chiavi (il payload resta sotto i 250 KB).
        # `mezzogiorno` non è salvato: il lettore lo ricava dalla regione.
        "interventions": {"columns": list(INTERVENTION_COLUMNS), "rows": [[x[c] for c in INTERVENTION_COLUMNS] for x in interventions]},
        "method": spec["method"],
    }


def run_checks(checks: dict[str, Any], sections: dict[str, Any]) -> None:
    """Ogni totale dichiarato nella spec deve uscire identico dai documenti: altrimenti la build si ferma."""
    if not checks:
        raise StudentatiError("spec senza controlli dei totali")
    for path, expected in checks.items():
        value: Any = sections
        for part in path.split("."):
            if not isinstance(value, dict) or part not in value:
                raise StudentatiError(f"controllo {path}: voce assente")
            value = value[part]
        if value != expected:
            raise StudentatiError(f"controllo {path}: {value!r} invece di {expected!r}")


def load_spec(path: Path = DEFAULT_SPEC) -> dict[str, Any]:
    return json.loads(path.read_text(encoding="utf-8"))


def serialize(data: dict[str, Any]) -> bytes:
    return (json.dumps(data, ensure_ascii=False, separators=(",", ":"), sort_keys=False) + "\n").encode("utf-8")


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--spec", type=Path, default=DEFAULT_SPEC)
    parser.add_argument("--write", action="store_true")
    parser.add_argument("--code-sha")
    parser.add_argument("--print", action="store_true", help="stampa il riepilogo senza scrivere")
    args = parser.parse_args()
    try:
        data = build(load_spec(args.spec))
    except (StudentatiError, KeyError) as error:
        print(f"studentati: {error}", file=sys.stderr)
        return 1
    payload = serialize(data)
    if args.print:
        print(json.dumps({k: data[k] for k in ("summary", "distance", "allegatoB", "money", "l338", "managers")}, ensure_ascii=False, indent=1, default=str)[:20000])
    if args.write:
        if not args.code_sha or not re.fullmatch(r"[0-9a-f]{40}", args.code_sha):
            print("studentati: --write richiede --code-sha di 40 caratteri", file=sys.stderr)
            return 1
        DEFAULT_OUTPUT.write_bytes(payload)
        receipt = {
            "schemaVersion": 1,
            "documentPath": DEFAULT_OUTPUT.relative_to(ROOT).as_posix(),
            "codeSha": args.code_sha,
            "sourceSha256": sha256(payload),
            "sourceBytes": len(payload),
            "version": data["version"],
        }
        DEFAULT_RECEIPT.write_text(json.dumps(receipt, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"studentati: payload {len(payload)} byte, sha256 {sha256(payload)}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
