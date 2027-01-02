#!/usr/bin/env python3
"""Capodanno in piazza: quanto spendono i Comuni per la notte di fine anno, dagli affidamenti ANAC.

Legge i ZIP mensili ufficiali dei CIG ANAC da luglio a dicembre dell'anno della
stagione (bloccati per SHA-256 in specs/anac-cig-2007-2025.source.json), le
aggiudicazioni e gli aggiudicatari ANAC (specs/anac-awardees.source.json), la
popolazione ISTAT SITUAS gia' nel repository e lo snapshot dello studio sulle
luminarie, per non contare due volte lo stesso CIG. Riusa le funzioni di
luminarie_natale.py senza cambiarne il comportamento.

Ogni CIG riceve una sola categoria:

- ``incluso``: evento della notte di Capodanno della stagione indicata, stazione
  appaltante Comune, importo presente, contratto non annullato;
- ``escluso``: con i motivi (altra stagione, piu' stagioni, solo luminarie, gia'
  nello studio luminarie, ente diverso dal Comune...);
- ``sospeso``: anomalia aperta, per esempio un probabile doppione o un override.

Un Comune con anche un solo CIG sospeso esce dalla classifica e dai totali.
Le eccezioni manuali stanno in specs/capodanno-piazza-<anno>.overrides.json, con
motivo e almeno un link. Tutti i conteggi (classifiche, regioni, componenti,
procedure, mesi) sono calcolati qui: la pagina li legge e li ricontrolla, non li
ricalcola. Gli importi ANAC sono IVA esclusa.
"""

from __future__ import annotations

import argparse
import json
import re
import sys
from collections import Counter, defaultdict
from decimal import Decimal
from pathlib import Path
from typing import Iterable

import luminarie_natale as L
from istat_residents import istat_tax_code

ROOT = L.ROOT
ContractError = L.ContractError
DEFAULT_AWARDEES = ROOT / ".cache" / "anac" / "aggiudicatari_csv.zip"
LUMINARIE_SNAPSHOT = ROOT / "src" / "content" / "studies" / "luminarie-natale-2025.json"
SEASON_MONTHS = range(7, 13)
DECISIONS = L.DECISIONS
CHECK_OUTCOMES = ("riscontrato", "non verificabile")
URL = re.compile(r"^https://\S+$")

# Filtro largo sulle righe dei ZIP: tiene tutto cio' che potrebbe riguardare la notte di fine anno.
BROAD = re.compile(
    r"CAPO ?D'? ?ANNO|SILVESTRO|FINE ANNO|FINE D'ANNO|31 ?(DICEMBRE|/12|\.12)|VEGLION|NUOVO ANNO|ANNO NUOVO"
    r"|ULTIMO DELL' ?ANNO|COUNTDOWN|L'ANNO CHE VERR|INIZIO ANNO",
    re.I,
)
CAPO_CORE = re.compile(
    r"CAPO ?D'? ?ANNO|CAPODANNO|VEGLION[EI] (DI|DEL) (FINE ANNO|CAPODANNO|SAN SILVESTRO)|NOTTE DI FINE ANNO|ULTIMO DELL' ?ANNO"
    r"|BRINDISI DI FINE ANNO|L'ANNO CHE VERR"
    r"|(CONCERT[OI]|FESTA|SPETTACOLO|EVENTO) (DI|DEL|PER IL|DI INIZIO|D'INIZIO) ?(NUOVO ANNO|ANNO NUOVO)|FINE ANNO IN PIAZZA"
    r"|(CONCERT[OI]|FESTA|SERATA|EVENTO|SPETTACOL[OI]|NOTTE|VEGLIA|CELEBRAZION[EI]|FESTEGGIAMENT[OI]|INTRATTENIMENTO) (MUSICAL[EI] )?"
    r"(DI|DEL|PER IL|PER LA|DELLA) (FINE|L'ULTIMO|ULTIMO|NOTTE DI FINE) ?(D'|DELL'|DELL' )?ANNO"
)
# San Silvestro, "31 dicembre" e "countdown" contano solo vicino a un evento: altrimenti sono vie, chiese,
# scadenze o lanterne semaforiche con il conto alla rovescia.
COUNTDOWN = re.compile(r"COUNTDOWN")
SILV = re.compile(r"(?<!VALLE )(?<!LOCALITA )(?<!LOCALITA' )(?<!LOCALITÀ )(?<!VIA )(?<!FRAZIONE )(?<!CHIESA DI )(?<!PIAZZA )\bS(AN|\.) ?SILVESTRO")
D31 = re.compile(r"(?<![-–/] )(?<![-–/])(?<!AL )(?<!FINO AL )31 ?(DICEMBRE|/12|\.12)")
EVT_NEAR = re.compile(r"CONCERT|SPETTACOL|EVENT(?!UAL)|FESTA|FESTEGG|SERATA|ANIMAZ|INTRATTEN|PIROTECN|FUOCHI|MUSIC|ARTIST|VEGLION|CORSA|PODISTIC|DJ\b|NOTTE")
NOT_EVENT_WINDOW = re.compile(r"PERIODO|DAL \d|\d{1,2}[./]\d{1,2}[./]20\d\d ?[-–/]|DURATA|SCADENZA|ENTRO")
FINE_ANNO_GEN = re.compile(r"FINE ANNO")
NOT_NYE = re.compile(
    r"CAPODANNO (CINESE|BIZANTIN|EBRAIC|LONGOBARD|PISANO|FIORENTINO|DELL'AGRICOLTURA|CELTIC|SARDO|ROCK D'ESTATE)|CINESE|BIZANTIN"
    r"|(ENTRO|ENTRO LA|CHIUSURA DI|CHIUSURA|SALDO DI|PREMI[OA]? DI|CONGUAGLIO DI|BILANCIO DI|SCRUTINI DI|ESAMI DI) FINE ANNO"
    r"|FINE ANNO SCOLASTIC|FINE ANNO ACCADEMIC|ANNO SCOLASTICO|AL 31 ?DICEMBRE|FINO AL 31|ENTRO IL 31|SINO AL 31|DAL \d{1,2}[^|]{0,25}AL 31 ?DICEMBRE"
)
XMAS = re.compile(r"NATAL|EPIFANIA|BEFANA|DICEMBRE|INVERNAL|MERCATIN|PRESEP|LUMINAR|ADDOBB|FESTIVIT|FESTE")
EVENTISH = re.compile(
    r"CONCERT|SPETTACOL|EVENT(?!UAL)|ANIMAZ|INTRATTEN|MANIFESTAZ|FESTA|FESTEGG|SERATA|VEGLION|PIROTECN|FUOCHI|PALCO|SERVICE|AUDIO"
    r"|SIAE|ARTIST|MUSIC|\bDJ\b|SICUREZZA|SECURITY|STEWARD|PULIZIA|ORGANIZZAZ|CAPODANNO|SILVESTRO|BAND|ORCHESTR"
)
LIGHTS = re.compile(
    r"LU[MN]{1,3}I?NARI|ADDOBB|DECORAZION|ILLUMINAZION[EI] (NATALIZ|FESTIV|ARTISTIC|DECORAT|SCENOGRAF)"
    r"|LUCI (DI NATALE|NATALIZ|D'ARTISTA|ARTISTICHE|DECORATIVE)"
)
# Uno spettacolo vero e proprio: "evento" da solo non basta (Jesolo: luminarie per l'"evento" di un'altra festa).
PERFORMANCE = re.compile(r"CONCERT|SPETTACOL|ANIMAZ|INTRATTEN|ARTIST(?!ICH)|\bDJ\b|PIROTECN|FUOCHI|MUSIC|ESIBIZ|VEGLION|BAND\b|ORCHESTR|AUDIO|SERVICE")
COMPONENTS = {
    "artista": r"CONCERT|ARTIST(?!ICH)|CACHET|ESIBIZION|CANTANT|\bBAND\b|ORCHESTR|\bDJ\b|DJ SET|SPETTACOLO MUSICALE|MUSICAL|\bLIVE\b"
               r"|TRIBUTE|GRUPPO MUSICALE|COMPAGNIA|CABARET|COMICO",
    "palco_service": r"PALCO|SERVICE|AUDIO|\bLUC[EI]\b|FONIC|AMPLIFIC|NOLEGG|ALLESTIM|STRUTTUR|LED ?WALL|MAXISCHERM|TRANSENN|BAGNI"
                     r"|GENERATOR|SCENOTECN|TENSOSTRUTT|ELETTRIC",
    "sicurezza": r"SICUREZZA|SECURITY|VIGILANZA|STEWARD|SAFETY|ANTINCENDIO|SANITAR|AMBULANZ|SOCCORSO|EMERGENZA|ANTITERROR|CONTROLLO ACCESS",
    "siae": r"SIAE|S\.I\.A\.E|DIRITTI D'AUTORE|DIRITTI DI AUTORE",
    "pirotecnico": r"PIROTECN|PIROMUSICAL|FUOCHI|DRON[EI]",
    "pulizia": r"PULIZIA|RIFIUTI|SPAZZAMENTO|IGIENE",
    "promozione": r"PROMOZION|PUBBLICIT|COMUNICAZ|GRAFIC|MANIFESTI|STAMPA|SOCIAL",
}
COMPONENTS = {k: re.compile(v) for k, v in COMPONENTS.items()}
# Riferimenti normativi e CIG padre: "D.LGS. N. 36 2023" non e' una stagione 2023.
LAW = re.compile(
    r"(D\.? ?LGS\.?|DECRETO LEGISLATIVO|LEGGE|\bL\.|D\.? ?P\.? ?R\.?|D\.? ?L\.?)[^|]{0,8}?(N\.? ?)?\d{1,3} ?(/|DEL) ?(19|20)\d\d\b"
    r"|\b(36|50|163|120|76|77) ?(/|DEL)? ?20(23|16|06|20|21)\b|CIG PADRE \w+"
)
# Un contratto attuativo di un accordo quadro paga una sola prestazione: l'accordo resta pluriennale, il contratto no.
CALL_OFF = re.compile(r"ATTUATIV|APPLICATIV|DISCENDENT")
FRAMEWORK = re.compile(r"ACCORDO QUADRO( (TRIENNALE|BIENNALE|QUADRIENNALE|PLURIENNALE))?")
DUPLICATE_TOLERANCE = Decimal("0.05")


def season_of(text: str, published: str, year: int) -> str:
    """Stagione della notte di fine anno indicata nell'oggetto, gia' ripulito dei riferimenti normativi."""
    y2, n2 = str(year)[2:], str(year + 1)[2:]
    if CALL_OFF.search(text):
        text = FRAMEWORK.sub(" ", text)
    years = set(re.findall(r"(?<!\d)20(2\d)(?!\d)", text))
    pairs = [(a, b) for a, b in L.PAIR.findall(text) if int(b) == int(a) + 1]
    if L.MULTI.search(text) or L.span_years(text) >= 2 or L.multi_season(text):
        return "pluriennale"
    if (y2, n2) in pairs:
        return "dichiarata"
    if pairs:
        return "altra:" + "/".join(pairs[0])
    if years:
        if years <= {n2} or years == {y2, n2}:
            return "dichiarata"  # "Capodanno 2026" e' la notte del 31/12/2025
        if years <= {y2}:
            return "anno-dicembre" if published >= f"{year}-07-01" else "ambigua"
        return "altra:" + ",".join(sorted(years))
    return "implicita" if published >= f"{year}-07-01" else "ambigua"


def new_year_match(text: str) -> bool:
    if CAPO_CORE.search(text):
        return True
    if "SEMAFOR" in text:
        text = COUNTDOWN.sub(" ", text)
    for pattern in (SILV, D31, COUNTDOWN):
        for match in pattern.finditer(text):
            window = text[max(0, match.start() - 80): match.end() + 80]
            if EVT_NEAR.search(window) and not NOT_EVENT_WINDOW.search(window):
                return True
    return False


def classify_row(row: dict[str, str], comuni: dict[str, dict], awards: dict[str, list[dict[str, str]]],
                 luminarie_cigs: set[str], year: int = 2025) -> dict | None:
    """Classifica un CIG. ``None`` se l'oggetto non riguarda la notte di fine anno."""
    text = f'{row["oggetto_gara"]} | {row["oggetto_lotto"]}'.upper()
    strong = new_year_match(text)
    generic = bool(FINE_ANNO_GEN.search(text)) and bool(EVENTISH.search(text))
    if not strong and not generic:
        return None
    cig = row["cig"].strip()
    if not L.CIG_RE.match(cig):
        raise ContractError(f"CIG non valido: {cig!r}")
    published = row["data_pubblicazione"].strip()[:10]
    owner_cf = istat_tax_code(row["cf_amministrazione_appaltante"].strip())
    delegating = istat_tax_code(row.get("CF_SA_DELEGANTE", "").strip())
    if row.get("FLAG_DELEGA", "").strip() == "1" and delegating in comuni:
        owner_cf = delegating
    comune = comuni.get(owner_cf)
    base = L.amount(row["importo_lotto"])
    awarded = sorted({v for v in (L.amount(a.get("importo_aggiudicazione")) for a in awards.get(cig, [])) if v})
    if len(awarded) > 1:
        value, kind = None, "aggiudicazioni-diverse"
    elif awarded:
        value, kind = awarded[0], "aggiudicato"
    else:
        value, kind = base, "base"

    reasons: list[str] = []
    not_nye = NOT_NYE.search(text)
    if not_nye and not (strong and "CAPODANNO" in text and not re.search(r"CINESE|BIZANTIN|EBRAIC", text)):
        reasons.append("non Capodanno: " + not_nye.group(0))
    if cig in luminarie_cigs:
        reasons.append("già nello studio luminarie")
    if LIGHTS.search(text) and not PERFORMANCE.search(text):
        reasons.append("solo luminarie")
    if comune is None:
        reasons.append("stazione non Comune")
    if row.get("DATA_CANCELLAZIONE", "").strip() or row.get("stato", "").strip().upper() != "ATTIVO":
        reasons.append("cancellato")
    if L.BAD_ESITO.search(row.get("ESITO", "").upper()):
        reasons.append("esito negativo: " + row["ESITO"].strip().lower())
    if "CONCESSIONE" in row.get("modalita_realizzazione", "").upper():
        reasons.append("concessione: importo non pagato dal Comune")
    found = season_of(LAW.sub(" ", text), published, year)
    if found not in ("dichiarata", "anno-dicembre", "implicita"):
        reasons.append("stagione " + found)
    if value is None or value <= 0:
        reasons.append("importo assente")

    cleaned = re.sub(r"\b(30|31) ?DICEMBRE|FINE ANNO", " ", text)
    feast = L.OTHER_FEAST.search(re.sub(
        r"FESTEGGIAMENT\w*|FESTA (DI|DEL|PER IL|DELLA NOTTE DI) (CAPODANNO|FINE ANNO|SAN SILVESTRO|S\. SILVESTRO)|S(AN|\.) ?SILVESTRO",
        " ", L.COMPANY.sub(" ", text)))
    mix = "misto" if (XMAS.search(cleaned) or feast or not strong) else "solo"
    return {
        "cig": cig,
        "published": published,
        "buyer": row["denominazione_amministrazione_appaltante"].strip(),
        "istat": comune["istatCode"] if comune else None,
        "object": (row["oggetto_lotto"] or row["oggetto_gara"]).strip(),
        "amount": str(value) if value is not None else None,
        "amountKind": kind,
        "procedure": row.get("tipo_scelta_contraente", "").strip(),
        "season": found,
        "mix": mix,
        "components": [k for k, rx in COMPONENTS.items() if rx.search(text)],
        "status": "escluso" if reasons else "incluso",
        "reasons": reasons,
        # Per i doppioni conta l'oggetto della gara: i lotti possono riassumerlo in modi diversi (Nuoro, Torino).
        "_norm": re.sub(r"\W+", " ", row["oggetto_gara"].upper()).strip(),
        "_key": (row["importo_lotto"].strip(), row["cf_amministrazione_appaltante"].strip(), text),
    }


def _links(rule: dict, where: str) -> list[str]:
    links = rule.get("links")
    if not isinstance(links, list) or not links or not all(isinstance(u, str) and URL.match(u) for u in links):
        raise ContractError(f"servono uno o piu' link https per {where}")
    return links


def duplicate_groups(records: Iterable[dict]) -> list[list[dict]]:
    """Possibili doppioni nello stesso Comune: stesso importo e stessa data, oppure stesso oggetto e importi entro il 5%."""
    pool = [r for r in records if r["status"] == "incluso"]
    parent = {r["cig"]: r["cig"] for r in pool}

    def find(c: str) -> str:
        while parent[c] != c:
            c = parent[c]
        return c

    by_cig = {r["cig"]: r for r in pool}
    for i, a in enumerate(pool):
        for b in pool[i + 1:]:
            if a["istat"] != b["istat"]:
                continue
            va, vb = Decimal(a["amount"]), Decimal(b["amount"])
            same_day = va == vb and a["published"] == b["published"]
            same_object = a["_norm"] == b["_norm"] and abs(va - vb) <= DUPLICATE_TOLERANCE * max(va, vb)
            if same_day or same_object:
                parent[find(a["cig"])] = find(b["cig"])
    groups: dict[str, list[dict]] = defaultdict(list)
    for cig in by_cig:
        groups[find(cig)].append(by_cig[cig])
    return [sorted(g, key=lambda r: r["cig"]) for g in groups.values() if len(g) > 1]


def public_awardees(rows: list[dict[str, str]]) -> list[dict]:
    """Aggiudicatari ANAC. Le persone fisiche (codice fiscale di 16 caratteri) non sono nominate."""
    named, people, seen = [], 0, set()
    for row in rows:
        cf = (row.get("codice_fiscale") or "").strip().upper()
        name = (row.get("denominazione") or "").strip()
        if not cf and not name:
            continue
        key = cf or name
        if key in seen:
            continue
        seen.add(key)
        if re.fullmatch(r"\d{11}", cf) and name:
            named.append({"name": name})
        else:
            people += 1
    named.sort(key=lambda a: a["name"])
    return named + [{"name": None, "naturalPerson": True}] * people


def _region_meta(comuni: dict[str, dict]) -> dict[str, dict]:
    meta: dict[str, dict] = defaultdict(lambda: {"comuni": 0, "population": 0})
    for c in comuni.values():
        meta[c["regionCode"]]["comuni"] += 1
        meta[c["regionCode"]]["population"] += int(c["residentPopulation"])
    return dict(meta)


def _per_capita(total: Decimal, population: int) -> str:
    return L.money(total / population)


def _per_capita_region(total: Decimal, population: int) -> str:
    # Per le regioni servono tre decimali: molte stanno sotto i dieci centesimi per abitante.
    return str((total / population).quantize(Decimal("0.001"), rounding="ROUND_HALF_UP"))


def _share(part: int, whole: int) -> str:
    return str((Decimal(part) * 100 / Decimal(whole)).quantize(Decimal("0.1"), rounding="ROUND_HALF_UP"))


def build_payload(rows: Iterable[dict[str, str]], comuni: dict[str, dict], awards: dict[str, list[dict[str, str]]],
                  awardees: dict[str, list[dict[str, str]]], luminarie_cigs: set[str], overrides: dict[str, dict],
                  checks: dict[str, dict], *, min_population: int, sources: dict, year: int = 2025,
                  region_meta: dict[str, dict] | None = None, focus_region: str = "20") -> dict:
    by_cig: dict[str, dict] = {}
    for row in rows:
        result = classify_row(row, comuni, awards, luminarie_cigs, year)
        if result is None:
            continue
        previous = by_cig.get(result["cig"])
        if previous is not None:
            if previous["_key"] != result["_key"]:
                raise ContractError(f"CIG duplicato con dati diversi: {result['cig']}")
            continue
        by_cig[result["cig"]] = result

    flagged = {}
    for group in duplicate_groups(by_cig.values()):
        for record in group:
            others = ", ".join(r["cig"] for r in group if r is not record)
            flagged[record["cig"]] = f"Possibile doppione di {others}: stesso Comune con stesso importo e data o con lo stesso oggetto."

    for cig, rule in overrides.items():
        if cig not in by_cig:
            raise ContractError(f"override per un CIG assente: {cig}")
        if rule.get("decision") not in DECISIONS or not str(rule.get("reason", "")).strip():
            raise ContractError(f"override senza decisione o motivo: {cig}")
        links = _links(rule, cig)
        record = by_cig[cig]
        if rule["decision"] != "exclude" and (record["istat"] is None or record["amount"] is None):
            raise ContractError(f"override non applicabile senza Comune o importo: {cig}")
        record["status"] = DECISIONS[rule["decision"]]
        record["note"] = rule["reason"].strip()
        record["links"] = links
        if record["status"] == "escluso" and not record["reasons"]:
            record["reasons"] = ["escluso a mano"]
        flagged.pop(cig, None)
    for cig, note in flagged.items():
        by_cig[cig]["status"] = "sospeso"
        by_cig[cig]["note"] = note

    for cig, check in checks.items():
        record = by_cig.get(cig)
        if record is None or record["status"] == "escluso":
            raise ContractError(f"verifica per un CIG non incluso: {cig}")
        if check.get("outcome") not in CHECK_OUTCOMES or not str(check.get("note", "")).strip():
            raise ContractError(f"verifica senza esito o nota: {cig}")
        item = {"outcome": check["outcome"], "note": check["note"].strip()}
        if "links" in check:
            item["links"] = _links(check, cig)
        record["check"] = item

    by_istat = {c["istatCode"]: c for c in comuni.values()}
    groups: dict[str, list[dict]] = defaultdict(list)
    for record in by_cig.values():
        if record["status"] in ("incluso", "sospeso"):
            groups[record["istat"]].append(record)

    def public(record: dict) -> dict:
        item = {k: record[k] for k in ("cig", "published", "object", "amountKind", "procedure", "season", "status", "mix", "components")}
        item["amount"] = L.money(Decimal(record["amount"]))
        if item["amount"] != record["amount"]:
            item["amountSource"] = record["amount"]
        item["awardees"] = public_awardees(awardees.get(record["cig"], []))
        for key in ("note", "links", "check"):
            if record.get(key):
                item[key] = record[key]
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
        entry.update({"group": "grandi" if population >= min_population else "piccoli",
                      "total": L.money(total), "perCapita": _per_capita(total, population)})
        ranked.append(entry)

    ranked.sort(key=lambda c: (-Decimal(c["perCapita"]), -Decimal(c["total"]), c["name"]))
    for group in ("grandi", "piccoli"):
        for rank, entry in enumerate((c for c in ranked if c["group"] == group), 1):
            entry["rank"] = rank
    suspended.sort(key=lambda c: c["name"])

    included = [c for entry in ranked for c in entry["contracts"]]
    cents = lambda items: sum((Decimal(c["amount"]) for c in items), Decimal(0))  # noqa: E731

    meta = region_meta or _region_meta(comuni)
    regions = []
    for code in sorted(meta):
        members = [c for c in ranked if c["regionCode"] == code]
        total = sum((Decimal(c["total"]) for c in members), Decimal(0))
        regions.append({
            "regionCode": code, "comuni": meta[code]["comuni"], "population": meta[code]["population"],
            "comuniWithContracts": len(members), "contracts": sum(len(c["contracts"]) for c in members),
            "total": L.money(total), "perCapita": _per_capita_region(total, meta[code]["population"]),
        })
    regions.sort(key=lambda r: (-Decimal(r["perCapita"]), r["regionCode"]))

    def area(selected: list[dict]) -> dict:
        comuni_n = sum(r["comuni"] for r in selected)
        with_contracts = sum(r["comuniWithContracts"] for r in selected)
        population = sum(r["population"] for r in selected)
        total = sum((Decimal(r["total"]) for r in selected), Decimal(0))
        return {"comuni": comuni_n, "comuniWithContracts": with_contracts, "sharePercent": _share(with_contracts, comuni_n),
                "population": population, "total": L.money(total), "perCapita": _per_capita_region(total, population)}

    focus = [r for r in regions if r["regionCode"] == focus_region]
    comparison = {"regionCode": focus_region, "region": area(focus), "rest": area([r for r in regions if r["regionCode"] != focus_region])} if focus else None

    components = {}
    for key in list(COMPONENTS) + ["generico"]:
        items = [c for c in included if (key in c["components"]) or (key == "generico" and not c["components"])]
        components[key] = {"contracts": len(items), "amount": L.money(cents(items))}
    procedures = {}
    for c in included:
        slot = "diretto" if c["procedure"] == "AFFIDAMENTO DIRETTO" else "negoziata" if "NEGOZIATA" in c["procedure"] else "altre"
        procedures.setdefault(slot, []).append(c)
    months = Counter(c["published"][:7] for c in included)
    mixes = {m: [c for c in included if c["mix"] == m] for m in ("solo", "misto")}

    excluded = [r for r in by_cig.values() if r["status"] == "escluso"]
    reasons = Counter(reason.split(":")[0] for r in excluded for reason in r["reasons"])
    out_of_scope: dict[str, list[dict]] = defaultdict(list)
    for r in excluded:
        if r["reasons"] == ["stazione non Comune"]:
            out_of_scope[r["buyer"]].append(r)
    buyers = sorted(({"buyer": b, "contracts": len(v), "amount": L.money(sum(Decimal(x["amount"]) for x in v))}
                     for b, v in out_of_scope.items()), key=lambda x: (-Decimal(x["amount"]), x["buyer"]))[:10]

    return {
        "schemaVersion": 1,
        "datasetId": f"capodanno-piazza-{year}",
        "season": f"{year}/{year + 1}",
        "publishedFrom": f"{year}-{SEASON_MONTHS[0]:02d}-01",
        "publishedTo": f"{year}-12-31",
        "minPopulation": min_population,
        "sources": sources,
        "totals": {
            "candidateContracts": len(by_cig),
            "includedContracts": len(included),
            "excludedContracts": len(excluded),
            "suspendedContracts": sum(1 for r in by_cig.values() if r["status"] == "sospeso"),
            "includedAmount": L.money(cents(included)),
            "rankedComuni": len(ranked),
            "withAwardee": sum(1 for c in included if any(a.get("name") or a.get("naturalPerson") for a in c["awardees"])),
            "exclusionReasons": dict(sorted(reasons.items(), key=lambda kv: (-kv[1], kv[0]))),
            "mix": {m: {"contracts": len(v), "amount": L.money(cents(v))} for m, v in mixes.items()},
            "components": components,
            "procedures": {k: {"contracts": len(procedures.get(k, [])), "amount": L.money(cents(procedures.get(k, [])))} for k in ("diretto", "negoziata", "altre")},
            "months": dict(sorted(months.items())),
        },
        "regions": regions,
        "comparison": comparison,
        "outOfScopeBuyers": buyers,
        "comuni": ranked,
        "suspended": suspended,
    }


def pinned_awardees(path: Path) -> dict:
    spec = json.loads(L.AWARDS_SPEC.read_text(encoding="utf-8"))
    resource = spec["inputs"].get("awardees")
    if not resource or resource.get("member", {}).get("name") != "aggiudicatari_csv.csv":
        raise ContractError("spec degli aggiudicatari ANAC non trovata")
    if L.sha256(path) != resource["archiveSha256"]:
        raise ContractError(f"SHA-256 diverso da quello bloccato per {path.name}")
    return resource


def load_awardees(path: Path, cigs: set[str]) -> dict[str, list[dict[str, str]]]:
    out: dict[str, list[dict[str, str]]] = defaultdict(list)
    for row in L.iter_zip_rows(path):
        cig = row["cig"].strip()
        if cig in cigs:
            out[cig].append({"denominazione": row["denominazione"], "codice_fiscale": row["codice_fiscale"], "ruolo": row["ruolo"]})
    return out


def luminarie_cigs(path: Path = LUMINARIE_SNAPSHOT) -> tuple[set[str], str]:
    data = json.loads(path.read_text(encoding="utf-8"))
    cigs = {k["cig"] for group in ("comuni", "suspended") for c in data[group] for k in c["contracts"]}
    return cigs, L.sha256(path)


def all_region_meta(year: int) -> dict[str, dict]:
    """Comuni e residenti per regione, compresi i Comuni senza codice fiscale."""
    geography = json.loads(L.GEOGRAPHY.read_text(encoding="utf-8"))
    columns = geography["columns"]
    rows = next(y for y in geography["years"] if y["year"] == year)["rows"]
    meta: dict[str, dict] = defaultdict(lambda: {"comuni": 0, "population": 0})
    for raw in rows:
        record = dict(zip(columns, raw))
        meta[record["regionCode"]]["comuni"] += 1
        meta[record["regionCode"]]["population"] += int(record["residentPopulation"])
    return dict(meta)


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--cig-dir", type=Path, default=L.DEFAULT_CIG_DIR)
    parser.add_argument("--awards", type=Path, default=L.DEFAULT_AWARDS)
    parser.add_argument("--awardees", type=Path, default=DEFAULT_AWARDEES)
    parser.add_argument("--year", type=int, default=2025)
    parser.add_argument("--min-population", type=int, default=5000)
    parser.add_argument("--out", type=Path, default=ROOT / "src" / "data" / "generated" / "capodanno-piazza-2025.json")
    parser.add_argument("--check", action="store_true", help="non scrive: fallisce se l'output committato e' diverso")
    args = parser.parse_args()

    overrides_path = ROOT / "scripts" / "etl" / "specs" / f"capodanno-piazza-{args.year}.overrides.json"
    spec = json.loads(overrides_path.read_text(encoding="utf-8"))
    archives = L.pinned_cig_archives(args.cig_dir, args.year, months=SEASON_MONTHS)
    awards_resource = L.pinned_awards(args.awards)
    awardees_resource = pinned_awardees(args.awardees)
    comuni, geography_generated, without_tax_code = L.load_comuni(args.year)
    lum_cigs, lum_sha = luminarie_cigs()

    candidates = [row for path, _ in archives for row in L.iter_zip_rows(path)
                  if BROAD.search(f"{row['oggetto_gara']} | {row['oggetto_lotto']}")]
    cigs = {row["cig"].strip() for row in candidates}
    awards = L.load_awards(args.awards, cigs)
    awardees = load_awardees(args.awardees, cigs)
    sources = {
        "cigArchives": [{"fileName": r["fileName"], "resourceUrl": r["resourceUrl"], "sha256": r["archiveSha256"]} for _, r in archives],
        "missingMonths": [f"{args.year + 1}-01"],
        "awards": {"resourceUrl": awards_resource["resourceUrl"], "sha256": awards_resource["archiveSha256"],
                   "sourceLastModified": awards_resource["sourceLastModified"]},
        "awardees": {"resourceUrl": awardees_resource["resourceUrl"], "sha256": awardees_resource["archiveSha256"],
                     "sourceLastModified": awardees_resource["sourceLastModified"]},
        "population": {"datasetId": "istat-municipality-geography", "generatedAt": geography_generated, "year": args.year,
                       "comuniWithoutTaxCode": without_tax_code},
        "luminarie": {"path": LUMINARIE_SNAPSHOT.relative_to(ROOT).as_posix(), "sha256": lum_sha, "contracts": len(lum_cigs)},
        "overrides": f"scripts/etl/specs/{overrides_path.name}",
        "cigDetailUrl": "https://dati.anticorruzione.it/superset/dashboard/dettaglio_cig/?cig=",
    }
    payload = build_payload(candidates, comuni, awards, awardees, lum_cigs, spec["overrides"], spec.get("checks", {}),
                            min_population=args.min_population, sources=sources, year=args.year,
                            region_meta=all_region_meta(args.year))
    text = json.dumps(payload, ensure_ascii=False, indent=1) + "\n"
    if args.check:
        if not args.out.is_file() or args.out.read_text(encoding="utf-8") != text:
            print(f"{args.out} non corrisponde all'ETL", file=sys.stderr)
            return 1
        return 0
    args.out.write_text(text, encoding="utf-8")
    totals = payload["totals"]
    print(f"inclusi {totals['includedContracts']} ({totals['includedAmount']} EUR), esclusi {totals['excludedContracts']}, "
          f"sospesi {totals['suspendedContracts']}, Comuni in classifica {totals['rankedComuni']}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
