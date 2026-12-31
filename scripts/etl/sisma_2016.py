#!/usr/bin/env python3
"""Sisma 2016 Centro Italia: proiezione corpus integrato e snapshot dello studio.

Fonti bloccate per byte e SHA-256 in scripts/etl/specs/sisma-2016.source.json.
Soldi: richiesto, concesso, liquidato, programmato, aggiudicato e pagato restano colonne
e dataset distinti. Non si inventano totali né si sommano fasi diverse.

Uso:
  python3 scripts/etl/sisma_2016.py --print-corpus-plan   # statistiche per registrare il corpus
  python3 scripts/etl/sisma_2016.py --register-corpus     # allinea lo spec integrato
  python3 scripts/etl/sisma_2016.py --publish-corpus
  python3 scripts/etl/sisma_2016.py --check-corpus
  python3 scripts/etl/sisma_2016.py --write-study
  python3 scripts/etl/sisma_2016.py --check-study
"""
from __future__ import annotations

import argparse
import csv
import gzip
import json
import tempfile

from decimal import Decimal, InvalidOperation
from pathlib import Path
from typing import Any

import integrated_curated_datasets as corpus
import sisma_2016_aperti as aperti
from integrated_corpus_append import append_integrated_datasets

ROOT = Path(__file__).resolve().parents[2]
SPEC_PATH = ROOT / "scripts/etl/specs/sisma-2016.source.json"
CORPUS_SPEC = ROOT / "scripts/etl/specs/integrated-curated-datasets.source.json"
CATALOG = ROOT / "src/data/generated/integrated/catalog.json"
ROWS = ROOT / "src/data/generated/integrated/rows"
RECEIPTS = ROOT / "data/source-ledger/datasets"


class SourceError(ValueError):
    pass


def verified(path: Path, meta: dict) -> bytes:
    raw = (ROOT / meta["path"]).read_bytes()
    if len(raw) != meta["bytes"] or corpus.sha256_bytes(raw) != meta["sha256"]:
        raise SourceError(f"byte o hash divergenti per {meta['path']}")
    return raw


def clean(value: str | None) -> str:
    if value is None:
        return ""
    return value.strip().replace("\r", "")


def money_cell(value: str, *, required: bool = False) -> str | None:
    text = clean(value)
    if not text:
        if required:
            raise SourceError("importo mancante")
        return None
    try:
        number = Decimal(text.replace(",", "."))
    except InvalidOperation as error:
        raise SourceError(f"importo non numerico: {text!r}") from error
    if not number.is_finite():
        raise SourceError("importo non finito")
    if number == number.to_integral_value():
        return str(int(number))
    return format(number.quantize(Decimal("0.01")), "f")


def read_csv(meta: dict) -> list[dict[str, str]]:
    raw = verified(ROOT / meta["path"], meta).decode("utf-8")
    rows = list(csv.DictReader(raw.splitlines()))
    if not rows:
        raise SourceError(f"CSV vuoto: {meta['path']}")
    return rows


def psv(headers: list[str], body: list[list[str | None]]) -> bytes:
    import io
    output = io.StringIO(newline="")
    writer = csv.writer(output, delimiter="|", lineterminator="\n")
    writer.writerow(headers)
    for row in body:
        writer.writerow(["" if cell is None else cell for cell in row])
    return output.getvalue().encode("utf-8")


def dataset_defs(spec: dict) -> list[dict[str, Any]]:
    urls = spec["sourceUrls"]
    foia = urls["foiaGithub"]
    return [
        {
            "id": "sisma-2016-quadro-fondi",
            "title": "Sisma 2016 · quadro sintesi per canale di finanziamento",
            "domain": "public-spending",
            "relativePath": "sisma-2016-quadro-fondi.psv",
            "authority": "official-primary",
            "licenseStatus": "not-declared",
            "caveats": [
                "Ogni riga è un canale e uno stato contabile distinto (richiesto, concesso, liquidato, programmato, finanziato, erogato, aggiudicato, pagato): non sommare righe diverse.",
                "Importi al centesimo dove la fonte li riporta, altrimenti arrotondati dalla fonte; non sono pagamenti unici né stock cumulativi comparabili tra canali.",
                "Date di aggiornamento differiscono per canale (privata 31/05/2026, pubblica 30/04/2026, PNC 11/11/2025): il periodo in colonna è quello dichiarato dalla fonte.",
            ],
            "sourceFields": ["URL fonte"],
            "project": lambda s: project_quadro(s),
        },
        {
            "id": "sisma-2016-privata-regione",
            "title": "Sisma 2016 · ricostruzione privata per regione (31/05/2026)",
            "domain": "public-spending",
            "relativePath": "sisma-2016-privata-regione.psv",
            "authority": "official-primary",
            "licenseStatus": "not-declared",
            "caveats": [
                "Richiesto, concesso e liquidato CDP sono fasi diverse: la percentuale liquidato su concesso non autorizza somme tra colonne.",
                "429 comuni nel perimetro privato; cantieri in corso e chiusi sono conteggi di pratiche, non persone.",
            ],
            "sourceFields": ["URL fonte"],
            "project": lambda s: project_privata_regione(s, foia),
        },
        {
            "id": "sisma-2016-privata-comune",
            "title": "Sisma 2016 · ricostruzione privata per comune (31/05/2026)",
            "domain": "public-spending",
            "relativePath": "sisma-2016-privata-comune.psv",
            "authority": "official-primary",
            "licenseStatus": "not-declared",
            "caveats": [
                "Include cratere e comuni fuori cratere con danni riconosciuti. Codice ISTAT comune in colonna dedicata.",
                "Importi in euro come da GE.DI.SI. / FOIA Commissario 23/07/2026.",
            ],
            "sourceFields": ["URL fonte"],
            "project": lambda s: project_privata_comune(s, foia),
        },
        {
            "id": "sisma-2016-pubblica-regione",
            "title": "Sisma 2016 · ricostruzione pubblica per regione (30/04/2026)",
            "domain": "public-spending",
            "relativePath": "sisma-2016-pubblica-regione.psv",
            "authority": "official-primary",
            "licenseStatus": "not-declared",
            "caveats": [
                "Importo programmato esclusa OC 126: costo previsto commissariale, non aggiudicato né pagato.",
                "Macrofasi FA_0, pre-lavori, in corso e concluse sono conteggi di opere, non importi pagati.",
            ],
            "sourceFields": ["URL fonte"],
            "project": lambda s: project_pubblica_regione(s, foia),
        },
        {
            "id": "sisma-2016-pubblica-fase",
            "title": "Sisma 2016 · opere pubbliche per fase FA (30/04/2026)",
            "domain": "public-spending",
            "relativePath": "sisma-2016-pubblica-fase.psv",
            "authority": "official-primary",
            "licenseStatus": "not-declared",
            "caveats": [
                "Fasi FA_0–FA_10 dalla piattaforma commissariale. FA_1–FA_6 sono pre-lavori; il 97,5% «avviato» del comunicato include queste fasi.",
            ],
            "sourceFields": ["URL fonte"],
            "project": lambda s: project_pubblica_fase(s, foia),
        },
        {
            "id": "sisma-2016-pubblica-comune",
            "title": "Sisma 2016 · ricostruzione pubblica per comune (30/04/2026)",
            "domain": "public-spending",
            "relativePath": "sisma-2016-pubblica-comune.psv",
            "authority": "official-primary",
            "licenseStatus": "not-declared",
            "caveats": [
                "350 righe per 332 codici ISTAT di Comune: alcune righe riuniscono più Comuni o riportano il nome in due grafie. Importo programmato non è stanziamento di bilancio unico.",
            ],
            "sourceFields": ["URL fonte"],
            "project": lambda s: project_pubblica_comune(s, foia),
        },
        {
            "id": "sisma-2016-pubblica-opere",
            "title": "Sisma 2016 · elenco opere pubbliche (30/04/2026)",
            "domain": "public-spending",
            "relativePath": "sisma-2016-pubblica-opere.psv",
            "authority": "official-primary",
            "licenseStatus": "not-declared",
            "caveats": [
                "3667 interventi con CUP, fase e importo programmato. CUP e CIG possono mancare o cambiare: audit indipendenti segnalano buchi di tracciabilità.",
                "Soggetto attuatore ricostruibile via OpenCUP quando assente in questa tabella.",
            ],
            "sourceFields": ["URL fonte"],
            "project": lambda s: project_pubblica_opere(s, foia),
        },
        {
            "id": "sisma-2016-gare",
            "title": "Sisma 2016 · gare e aggiudicazioni BDAP-MOP / ANAC (2016-2026)",
            "domain": "procurement",
            "relativePath": "sisma-2016-gare.psv",
            "authority": "official-primary",
            "licenseStatus": "not-declared",
            "caveats": [
                "8163 righe gara su 7326 CIG unici e 1272 CUP: deduplicare sempre per CIG prima di sommare importi.",
                "Base d'asta e importo aggiudicazione sono distinti. I lotti di accordo quadro sono tetti di spesa: non si sommano ai contratti che ne derivano.",
                "Persone fisiche, ditte individuali e studi professionali sono indicati senza nome né codice fiscale.",
                "Copertura parziale del programmato commissariale: non tutte le opere hanno gara tracciata in BDAP-MOP.",
            ],
            "sourceFields": ["URL fonte"],
            "project": lambda s: project_gare(s, spec["sourceUrls"]["anac"], foia),
        },
        {
            "id": "sisma-2016-pagamenti-cup",
            "title": "Sisma 2016 · pagamenti SAL BDAP-MOP per CUP (2017-2026)",
            "domain": "public-spending",
            "relativePath": "sisma-2016-pagamenti-cup.psv",
            "authority": "official-primary",
            "licenseStatus": "not-declared",
            "caveats": [
                "Pagamenti osservati solo per 847 CUP su migliaia presenti: copertura fortemente incompleta (circa 385,6 mln € tracciati).",
                "Non sostituisce la contabilità speciale commissariale.",
            ],
            "sourceFields": ["URL fonte"],
            "project": lambda s: project_pagamenti(s, spec["sourceUrls"]["bdap"], foia),
        },
        {
            "id": "sisma-2016-opencup",
            "title": "Sisma 2016 · schede OpenCUP collegate",
            "domain": "public-spending",
            "relativePath": "sisma-2016-opencup.psv",
            "authority": "official-primary",
            "licenseStatus": "not-declared",
            "caveats": [
                "Dettaglio progetto e soggetto attuatore da OpenCUP per i CUP del perimetro sisma. Importo costo e finanziamento non sono liquidazioni commissariali.",
            ],
            "sourceFields": ["URL fonte"],
            "project": lambda s: project_opencup(s, spec["sourceUrls"]["opencup"], foia),
        },
        {
            "id": "sisma-2016-enti-attuatori",
            "title": "Sisma 2016 · anagrafica enti attuatori (IPA)",
            "domain": "public-spending",
            "relativePath": "sisma-2016-enti-attuatori.psv",
            "authority": "official-primary",
            "licenseStatus": "not-declared",
            "caveats": [
                "Raccordo codice fiscale / PIVA attuatore con codice IPA, da open data FOIA 2026.",
            ],
            "sourceFields": ["URL fonte"],
            "project": lambda s: project_enti(s, foia),
        },
        {
            "id": "sisma-2016-cup-cig",
            "title": "Sisma 2016 · collegamenti CUP–CIG",
            "domain": "procurement",
            "relativePath": "sisma-2016-cup-cig.psv",
            "authority": "official-primary",
            "licenseStatus": "not-declared",
            "caveats": [
                "Tabella di collegamento CUP, CIG e URL BDNCP: utile per seguire la filiera; un CUP può avere più CIG.",
            ],
            "sourceFields": ["URL fonte", "URL CIG"],
            "project": lambda s: project_cup_cig(s, foia),
        },
        {
            "id": "sisma-2016-ordinanze",
            "title": "Sisma 2016 · ordinanze e atti commissariali (catalogo)",
            "domain": "public-spending",
            "relativePath": "sisma-2016-ordinanze.psv",
            "authority": "official-primary",
            "licenseStatus": "not-declared",
            "caveats": [
                "Catalogo di 416 atti con titolo e URL di download dal sito del Commissario: non contiene importi allocati per singola ordinanza.",
            ],
            "sourceFields": ["URL fonte"],
            "project": lambda s: project_ordinanze(s, spec["sourceUrls"]["rapporto2026"]),
        },
        {
            "id": "sisma-2016-riscontro-actionaid",
            "title": "Sisma 2016 · riscontro ActionAid sulle opere pubbliche (30/04/2025)",
            "domain": "public-spending",
            "relativePath": "sisma-2016-riscontro-actionaid.psv",
            "authority": "mixed-official-records",
            "licenseStatus": "not-declared",
            "caveats": [
                "Tabella di riscontro curata da OnData/ActionAid su open data commissariali e schede CUP: la fase è al 30/04/2025, non alla data FOIA 2026.",
                "Non sostituisce il file opere pubbliche 2026: serve per incrociare fasi, ordinanze e URL CUP aggiuntivi.",
            ],
            "sourceFields": ["URL fonte", "URL CUP", "URL ordinanza"],
            "project": lambda s: project_riscontro_actionaid(s, foia),
        },
        {
            "id": "sisma-2016-pnrr-cratere",
            "title": "Sisma 2016 · progetti PNRR/ReGiS localizzati nei comuni del cratere",
            "domain": "public-spending",
            "relativePath": "sisma-2016-pnrr-cratere.psv",
            "authority": "official-primary",
            "licenseStatus": "verified-open-cc-by-4.0",
            "caveats": [
                "Selezione da catalogo nazionale Italia Domani (rilascio 13/06/2026 già nel corpus DVNS): include tutti i progetti con localizzazione in uno dei comuni ISTAT del perimetro commissariale, non solo NextAppennino o PNC.",
                "Finanziamento PNRR e totale non sono pagamenti ReGiS né liquidazioni sisma: non sommare con importi commissariali.",
            ],
            "sourceFields": ["URL progetti"],
            "project": lambda s: project_pnrr_cratere(s),
        },
        *aperti.definizioni(spec),
    ]


QUADRO_HEADERS = [
    "Canale",
    "Ambito",
    "Periodo",
    "Stato del dato",
    "Importo (euro)",
    "Unità di misura",
    "Dettaglio",
    "Fonte",
    "Data aggiornamento",
    "URL fonte",
]


def project_quadro(spec: dict) -> bytes:
    rows = read_csv(spec["assets"]["quadro"])
    body: list[list[str | None]] = []
    for row in rows:
        body.append([
            clean(row["canale"]),
            clean(row["ambito"]),
            clean(row["periodo"]),
            clean(row["stato_dato"]),
            money_cell(row["importo_eur"], required=True),
            clean(row["unita_misura"]),
            clean(row["dettaglio"]),
            clean(row["fonte"]),
            clean(row["data_aggiornamento"]),
            clean(row["url_fonte"]),
        ])
    return psv(QUADRO_HEADERS, body)


def project_privata_regione(spec: dict, foia: str) -> bytes:
    headers = [
        "Regione",
        "Comuni",
        "RCR presentate",
        "RCR approvate",
        "Importo richiesto (euro)",
        "Importo concesso (euro)",
        "Importo liquidato CDP (euro)",
        "Percentuale liquidato su concesso",
        "Cantieri in corso",
        "Cantieri chiusi",
        "URL fonte",
    ]
    body = []
    for row in read_csv(spec["assets"]["privataRegione"]):
        if clean(row["regione"]).lower() == "totale":
            continue
        body.append([
            clean(row["regione"]),
            clean(row["comuni"]),
            clean(row["rcr_presentate"]),
            clean(row["rcr_approvate"]),
            money_cell(row["importo_richiesto_eur"], required=True),
            money_cell(row["importo_concesso_eur"], required=True),
            money_cell(row["importo_liquidato_eur"], required=True),
            clean(row["pct_liquidato_su_concesso"]),
            clean(row["cantieri_in_corso"]),
            clean(row["cantieri_chiusi"]),
            foia,
        ])
    return psv(headers, body)


def project_privata_comune(spec: dict, foia: str) -> bytes:
    headers = [
        "Regione",
        "Provincia",
        "Comune",
        "Codice ISTAT comune",
        "RCR presentate",
        "RCR approvate",
        "Importo richiesto (euro)",
        "Importo concesso (euro)",
        "Importo liquidato CDP (euro)",
        "Cantieri in corso",
        "Cantieri chiusi",
        "URL fonte",
    ]
    body = []
    for row in read_csv(spec["assets"]["privataComune"]):
        body.append([
            clean(row["regione"]),
            clean(row["provincia"]),
            clean(row["comune"]),
            clean(row["cod_istat_comune"]),
            clean(row["rcr_presentate"]),
            clean(row["rcr_approvate"]),
            money_cell(row["importo_richiesto"], required=True),
            money_cell(row["importo_concesso"], required=True),
            money_cell(row["importo_liquidato"], required=True),
            clean(row["cantieri_in_corso"]),
            clean(row["cantieri_chiusi"]),
            foia,
        ])
    return psv(headers, body)


def project_pubblica_regione(spec: dict, foia: str) -> bytes:
    headers = [
        "Regione",
        "Interventi",
        "Importo programmato (euro)",
        "FA_0 non avviati",
        "FA_1-FA_6 pre-lavori",
        "FA_7 lavori in corso",
        "FA_8-FA_9 conclusi",
        "Con CUP valido",
        "URL fonte",
    ]
    body = []
    for row in read_csv(spec["assets"]["pubblicaRegione"]):
        body.append([
            clean(row["regione"]),
            clean(row["interventi"]),
            money_cell(row["importo_programmato_eur"], required=True),
            clean(row["fa0_non_avviati"]),
            clean(row["fa1_fa6_pre_lavori"]),
            clean(row["fa7_lavori_in_corso"]),
            clean(row["fa8_fa9_conclusi"]),
            clean(row["con_cup_valido"]),
            foia,
        ])
    return psv(headers, body)


def project_pubblica_fase(spec: dict, foia: str) -> bytes:
    headers = [
        "Fase al 30/04/2026",
        "Interventi",
        "Percentuale interventi",
        "Importo programmato (euro)",
        "URL fonte",
    ]
    body = []
    for row in read_csv(spec["assets"]["pubblicaFase"]):
        body.append([
            clean(row["fase_al_30_aprile_2026"]),
            clean(row["interventi"]),
            clean(row["pct_interventi"]),
            money_cell(row["importo_programmato_eur"], required=True),
            foia,
        ])
    return psv(headers, body)


def project_pubblica_comune(spec: dict, foia: str) -> bytes:
    headers = [
        "Regione",
        "Provincia",
        "Comune",
        "Interventi",
        "Importo programmato (euro)",
        "FA_0 non avviati",
        "FA_1-FA_6 pre-lavori",
        "FA_7 lavori in corso",
        "FA_8-FA_9 conclusi",
        "URL fonte",
    ]
    body = []
    for row in read_csv(spec["assets"]["pubblicaComune"]):
        body.append([
            clean(row["regione"]),
            clean(row["provincia"]),
            clean(row["comune"]),
            clean(row["interventi"]),
            money_cell(row["importo_programmato_eur"], required=True),
            clean(row["fa0_non_avviati"]),
            clean(row["fa1_fa6_pre_lavori"]),
            clean(row["fa7_lavori_in_corso"]),
            clean(row["fa8_fa9_conclusi"]),
            foia,
        ])
    return psv(headers, body)


PUBBLICA_OPERE_HEADERS = [
    "Comune",
    "Provincia",
    "Regione",
    "Codice ISTAT comune",
    "Categoria OCOS",
    "Etichetta OCOS",
    "ID intervento EUES",
    "CUP",
    "Codice USR",
    "Denominazione intervento",
    "Categoria",
    "Importo programmato esclusi OC 126 (euro)",
    "Fase al 30/04/2026",
    "Ordinanza attuale",
    "Codice fase",
    "Etichetta fase",
    "Soggetto attuatore",
    "CF/P.IVA soggetto attuatore",
    "URL fonte",
]


def project_pubblica_opere(spec: dict, foia: str) -> bytes:
    body = []
    for row in read_csv(spec["assets"]["pubblicaOpere"]):
        body.append([
            clean(row["comune"]),
            clean(row["prov"]),
            clean(row["regione"]),
            clean(row["cod_istat_comune"]),
            clean(row["ocos"]),
            clean(row["ocos_label"]),
            clean(row["eues_id_norm"] or row["eues_id"]),
            clean(row["cupxall"]),
            clean(row["codice_usr"]),
            clean(row["denominazione_interventoxall"]),
            clean(row["categoria"]),
            money_cell(row["importo_programmato_esclusi_oc_126"]),
            clean(row["fase_di_avanzamento_al_30_aprile_2026"]),
            clean(row["ordinanza_attuale"]),
            clean(row["fase_id"]),
            clean(row["fase_label"]),
            clean(row["soggetto_attuatore"]),
            clean(row["cf_piva_soggetto_attuatore"]),
            foia,
        ])
    return psv(PUBBLICA_OPERE_HEADERS, body)


def project_gare(spec: dict, anac: str, foia: str) -> bytes:
    headers = [
        "CUP",
        "CIG",
        "Oggetto gara",
        "Data pubblicazione gara",
        "Tipo scelta contraente",
        "Stazione appaltante",
        "Aggiudicatario",
        "CF aggiudicatario",
        "Importo base d'asta (euro)",
        "Importo aggiudicazione (euro)",
        "URL fonte",
    ]
    body = []
    for row in read_csv(spec["assets"]["gare"]):
        body.append([
            clean(row["cup"]),
            clean(row["cig"]),
            clean(row["oggetto_gara"]),
            clean(row["data_pubblicazione_gara"]),
            clean(row["tipo_scelta_contraente"]),
            clean(row["ente"]),
            clean(row["aggiudicatario"]),
            clean(row["cf_aggiudicatario"]),
            money_cell(row["importo_base_asta"]),
            money_cell(row["importo_aggiudicazione"]),
            foia,
        ])
    # sanity: unique CIG count documented in caveats
    cigs = {clean(r["cig"]) for r in read_csv(spec["assets"]["gare"]) if clean(r["cig"])}
    if len(cigs) < 7000:
        raise SourceError(f"CIG unici inattesi: {len(cigs)}")
    return psv(headers, body)


def project_pagamenti(spec: dict, bdap: str, foia: str) -> bytes:
    headers = ["CUP", "Anno", "Importo pagato (euro)", "URL fonte"]
    body = []
    for row in read_csv(spec["assets"]["pagamenti"]):
        body.append([
            clean(row["cup"]),
            clean(row["anno"]),
            money_cell(row["importo_pagato"], required=True),
            foia,
        ])
    return psv(headers, body)


def project_opencup(spec: dict, opencup_url: str, foia: str) -> bytes:
    headers = [
        "CUP",
        "Soggetto titolare",
        "CF/P.IVA soggetto",
        "Categoria soggetto",
        "Sotto-categoria soggetto",
        "Natura",
        "Tipologia intervento",
        "Settore intervento",
        "Sotto-settore intervento",
        "Categoria intervento",
        "Descrizione CUP",
        "Anno decisione",
        "Importo costo progetto (euro)",
        "Importo finanziamento (euro)",
        "Tipo copertura",
        "Strumento",
        "Numero CUP collegati",
        "CUP master collegato",
        "URL OpenCUP",
        "URL fonte",
    ]
    body = []
    for row in read_csv(spec["assets"]["opencup"]):
        url = clean(row["url_opencup"]) or opencup_url
        body.append([
            clean(row["cup"]),
            clean(row["soggetto_titolare"]),
            clean(row["cf_piva_soggetto"]),
            clean(row["categoria_soggetto"]),
            clean(row["sotto_categoria_soggetto"]),
            clean(row["natura"]),
            clean(row["tipologia_intervento"]),
            clean(row["settore_intervento"]),
            clean(row["sotto_settore_intervento"]),
            clean(row["categoria_intervento"]),
            clean(row["descrizione_cup"]),
            clean(row["anno_decisione"]),
            money_cell(row["importo_costo_progetto"]),
            money_cell(row["importo_finanziamento"]),
            clean(row["tipo_copertura"]),
            clean(row["strumento"]),
            clean(row["numero_cup_collegati"]),
            clean(row["cup_master_collegato"]),
            url,
            foia,
        ])
    return psv(headers, body)


def project_enti(spec: dict, foia: str) -> bytes:
    headers = [
        "CF/P.IVA soggetto attuatore",
        "Codice IPA",
        "Denominazione IPA",
        "Fonte IPA",
        "URL fonte",
    ]
    body = []
    for row in read_csv(spec["assets"]["enti"]):
        body.append([
            clean(row["cf_piva_soggetto_attuatore"]),
            clean(row["cod_ipa"]),
            clean(row["denominazione_ipa"]),
            clean(row["fonte_ipa"]),
            foia,
        ])
    return psv(headers, body)


def project_cup_cig(spec: dict, foia: str) -> bytes:
    headers = ["CUP", "CIG", "URL CIG", "URL fonte"]
    body = []
    for row in read_csv(spec["assets"]["cupCig"]):
        body.append([
            clean(row["cup"]),
            clean(row["cig"]),
            clean(row["url_cig"]),
            foia,
        ])
    return psv(headers, body)


def project_ordinanze(spec: dict, landing: str) -> bytes:
    headers = [
        "Tipo id",
        "Tipo etichetta",
        "Numero atti",
        "Titolo",
        "Data pubblicazione",
        "Titolo download",
        "URL download",
        "URL fonte",
    ]
    body = []
    for row in read_csv(spec["assets"]["ordinanze"]):
        url = clean(row["download_url"]) or landing
        body.append([
            clean(row["tipo_id"]),
            clean(row["tipo_label"]),
            clean(row["n"]),
            clean(row["titolo"]),
            clean(row["data_pubblicazione"]),
            clean(row["download_titolo"]),
            url,
            landing,
        ])
    return psv(headers, body)


def project_riscontro_actionaid(spec: dict, foia: str) -> bytes:
    headers = [
        "Comune",
        "Provincia",
        "Categoria OCOS",
        "ID intervento EUES",
        "Ordinanza attuale",
        "Regione",
        "CUP",
        "Denominazione intervento",
        "Categoria",
        "Soggetto attuatore",
        "Importo programmato (euro)",
        "Fase al 30/04/2025",
        "URL CUP",
        "Codice ISTAT comune",
        "URL ordinanza",
        "URL fonte",
    ]
    body: list[list[str | None]] = []
    for row in read_csv(spec["assets"]["riscontroActionAid"]):
        body.append([
            clean(row["comune"]),
            clean(row["prov"]),
            clean(row["ocos"]),
            clean(row["eues_id"]),
            clean(row["ordinanza_attuale"]),
            clean(row["regione"]),
            clean(row["cupxall"]),
            clean(row["denominazione_interventoxall"]),
            clean(row["categoria"]),
            clean(row["soggetto_attuatore"]),
            money_cell(row["importo_totale_dellintervento_x_all_hp_1"]),
            clean(row["fase_di_avanzamento_al_30_aprile_2025"]),
            clean(row["url_cup"]),
            clean(row["cod_istat_comune"]),
            clean(row["url_ordinanza"]),
            foia,
        ])
    return psv(headers, body)


def project_pnrr_cratere(spec: dict) -> bytes:
    headers = [
        "CUP",
        "Codice Locale Progetto",
        "Codice Univoco Submisura",
        "Missione",
        "Componente",
        "Titolo Progetto",
        "Soggetto Attuatore",
        "Finanziamento PNRR (euro)",
        "Finanziamento Totale (euro)",
        "Stato Avanzamento Progetto",
        "Localizzazioni",
        "URL progetti",
    ]
    body: list[list[str | None]] = []
    url = "https://www.italiadomani.gov.it/content/dam/sogei-ng/opendata/PNRR_Progetti.csv"
    for row in read_csv(spec["assets"]["pnrrCratere"]):
        body.append([
            clean(row["CUP"]),
            clean(row["Codice Locale Progetto"]),
            clean(row["Codice Univoco Submisura"]),
            clean(row["Missione"]),
            clean(row["Componente"]),
            clean(row["Titolo Progetto"]),
            clean(row["Soggetto Attuatore"]),
            money_cell(row["Finanziamento PNRR (euro)"]),
            money_cell(row["Finanziamento Totale (euro)"]),
            clean(row["Stato Avanzamento Progetto"]),
            clean(row["Localizzazioni"]),
            clean(row["URL progetti"]) or url,
        ])
    return psv(headers, body)


def build_payloads(spec: dict) -> dict[str, bytes]:
    return {item["id"]: item["project"](spec) for item in dataset_defs(spec)}


def corpus_item_template(defn: dict[str, Any], payload: bytes) -> dict[str, Any]:
    import csv as csvmod
    import io
    rows = list(csvmod.reader(io.StringIO(payload.decode("utf-8")), delimiter="|"))
    headers = rows[0]
    data_rows = rows[1:]
    return {
        "id": defn["id"],
        "title": defn["title"],
        "domain": defn["domain"],
        "relativePath": defn["relativePath"],
        "dataKind": "delimited",
        "delimiter": "pipe",
        "authority": defn["authority"],
        "licenseStatus": defn["licenseStatus"],
        "publication": "rows",
        "evidenceLabel": "documented-fact",
        "sourceFields": defn["sourceFields"],
        "privateFields": [],
        "caveats": defn["caveats"],
        "expected": {
            "bytes": len(payload),
            "sha256": corpus.sha256_bytes(payload),
            "rows": len(data_rows),
            "columns": len(headers),
            "headers": headers,
        },
    }


def metadata_overrides(spec: dict) -> dict[str, dict]:
    urls = spec["sourceUrls"]
    common = {
        "holder": spec["holder"],
        "referencePeriod": "Sisma Centro Italia 2016-2026; date di taglio distinte per dataset (privata 31/05/2026, pubblica 30/04/2026, PNC 11/11/2025)",
        "publicationDate": "2026-07-23",
        "acquisitionDate": spec["acquisitionDate"],
        "checkedAt": spec["checkedAt"],
        "updateFrequency": "Aggiornamenti commissariali e FOIA; snapshot DVNS 31/12/2026",
        "canonicalUrls": sorted({
            urls["rapporto2026"],
            urls["comunicato2026"],
            urls["foiaGithub"],
            urls["cortePnc"],
            urls["corteFsue"],
            urls["bdap"],
            urls["anac"],
            urls["opencup"],
        }),
    }
    return {item["id"]: {**common, **item.get("metadata", {})} for item in dataset_defs(spec)}


def build_study_snapshot(spec: dict, payloads: dict[str, bytes]) -> dict[str, Any]:
    import csv as csvmod
    import io

    priv_reg = list(csvmod.DictReader(io.StringIO(payloads["sisma-2016-privata-regione"].decode()), delimiter="|"))
    pub_fase = list(csvmod.DictReader(io.StringIO(payloads["sisma-2016-pubblica-fase"].decode()), delimiter="|"))
    quadro = list(csvmod.DictReader(io.StringIO(payloads["sisma-2016-quadro-fondi"].decode()), delimiter="|"))
    gare_rows = list(csvmod.DictReader(io.StringIO(payloads["sisma-2016-gare"].decode()), delimiter="|"))

    cigs = {r["CIG"] for r in gare_rows if r["CIG"]}
    cups_gare = {r["CUP"] for r in gare_rows if r["CUP"]}

    camerino_priv = next((r for r in read_csv(spec["assets"]["privataComune"]) if clean(r["comune"]).upper() == "CAMERINO"), None)
    camerino_pub = next((r for r in read_csv(spec["assets"]["pubblicaComune"]) if clean(r["comune"]).upper() == "CAMERINO"), None)

    macro = {chiave: {"interventi": 0, "importoCents": 0} for chiave in ("non_avviati", "pre_lavori", "in_corso", "conclusi", "rinunce")}
    for row in pub_fase:
        voce = macro[aperti.macrofase(row["Fase al 30/04/2026"])]
        voce["interventi"] += int(row["Interventi"])
        voce["importoCents"] += int(Decimal(row["Importo programmato (euro)"]) * 100)

    gare_cig: dict[str, dict[str, str]] = {}
    for row in gare_rows:
        gare_cig.setdefault(row["CIG"], row)

    return {
        "id": "sisma-2016-centro-italia",
        "schemaVersion": 2,
        "title": "Sisma 2016 Centro Italia: fondi e avanzamento ricostruzione",
        "updatedAt": "2026-12-31",
        "caveats": [
            "Stanziato, programmato, richiesto, concesso, aggiudicato, liquidato ed erogato misurano fasi diverse dello stesso denaro: qui restano separati.",
            "Ogni gara conta una volta sola, con il suo CIG. I lotti di accordo quadro sono tetti di spesa e restano separati dai contratti.",
        ],
        "quadro": [
            {
                "canale": r["Canale"],
                "dettaglio": r["Dettaglio"],
                "fonte": r["Fonte"],
                "url": r["URL fonte"],
                "stato": r["Stato del dato"],
                "importoCents": int(Decimal(r["Importo (euro)"]) * 100),
                "dataAggiornamento": r["Data aggiornamento"],
            }
            for r in quadro
        ],
        "privataRegioni": [
            {
                "regione": r["Regione"],
                "richiestoCents": int(Decimal(r["Importo richiesto (euro)"]) * 100),
                "concessoCents": int(Decimal(r["Importo concesso (euro)"]) * 100),
                "liquidatoCents": int(Decimal(r["Importo liquidato CDP (euro)"]) * 100),
                "rcrPresentate": int(r["RCR presentate"]),
                "rcrApprovate": int(r["RCR approvate"]),
            }
            for r in priv_reg
        ],
        "pubblicaMacrofasi": {k: dict(v) for k, v in macro.items()},
        "gare": {
            "righe": len(gare_rows),
            "cigUnici": len(cigs),
            "cupConGara": len(cups_gare),
            "baseAstaCents": sum(int(Decimal(r["Importo base d'asta (euro)"] or 0) * 100) for r in gare_cig.values()),
            "conAggiudicazione": sum(1 for r in gare_cig.values() if Decimal(r["Importo aggiudicazione (euro)"] or 0) > 0),
        },
        **aperti.studio(spec),
        "focusCamerino": {
            "privata": None
            if not camerino_priv
            else {
                "richiestoCents": int(Decimal(clean(camerino_priv["importo_richiesto"]).replace(",", ".")) * 100),
                "concessoCents": int(Decimal(clean(camerino_priv["importo_concesso"]).replace(",", ".")) * 100),
                "liquidatoCents": int(Decimal(clean(camerino_priv["importo_liquidato"]).replace(",", ".")) * 100),
                "cantieriInCorso": int(clean(camerino_priv["cantieri_in_corso"]) or "0"),
            },
            "pubblica": None
            if not camerino_pub
            else {
                "interventi": int(clean(camerino_pub["interventi"]) or "0"),
                "programmatoCents": int(Decimal(clean(camerino_pub["importo_programmato_eur"]).replace(",", ".")) * 100),
            },
        },
        "datasets": list(payloads.keys()),
        "gaps": [
            "I pagamenti pubblicati riguardano 847 opere. La contabilità speciale del Commissario non è pubblicata opera per opera.",
            "Le comunicazioni ad ANAC dipendono dalle stazioni appaltanti: date di fine lavori, collaudi e sospensioni mancano per gran parte dei contratti.",
            "ANAC non pubblica la scheda di 609 CIG collegati alle opere, quasi tutti affidamenti diretti dal 2024 al 2026.",
            "Le graduatorie NextAppennino delle ordinanze 45, 46, 55, 56 e 58 sono immagini e non sono comprese.",
            "Per l'emergenza abitativa manca una serie nazionale: la spesa per voce è disponibile solo per il Lazio, dal 2016 al 2019.",
            "Nei dati privati per Comune la fonte riporta per Montebuono un importo liquidato negativo: il valore è rimasto come nella fonte.",
        ],
        "sources": spec["sourceUrls"],
    }


def register_corpus(spec: dict, payloads: dict[str, bytes]) -> None:
    """Allinea lo spec del corpus a definizioni, byte e metadati di questo modulo."""
    documento = json.loads(CORPUS_SPEC.read_text(encoding="utf-8"))
    voci = {d["id"]: corpus_item_template(d, payloads[d["id"]]) for d in dataset_defs(spec)}
    presenti = {d["id"] for d in documento["datasets"]}
    documento["datasets"] = [voci.get(d["id"], d) for d in documento["datasets"]]
    documento["datasets"] += [voce for codice, voce in voci.items() if codice not in presenti]
    documento["sourceMetadata"]["overrides"].update(metadata_overrides(spec))
    CORPUS_SPEC.write_text(json.dumps(documento, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def publish_corpus(spec: dict, payloads: dict[str, bytes]) -> None:
    with tempfile.TemporaryDirectory() as directory:
        source_root = Path(directory)
        for dataset_id, payload in payloads.items():
            (source_root / f"{dataset_id}.psv").write_bytes(payload)
        append_integrated_datasets(
            spec_path=CORPUS_SPEC,
            source_root=source_root,
            dataset_ids=set(payloads),
            catalog_path=CATALOG,
            rows_dir=ROWS,
            receipts_dir=RECEIPTS,
            proof_path=ROOT / "data/source-ledger/dataset-proof.json",
            release_proof_path=ROOT / "data/source-ledger/release-proof.json",
        )


def check_corpus(spec: dict, payloads: dict[str, bytes]) -> None:
    spec_doc, datasets = corpus.load_spec(CORPUS_SPEC)
    catalog = json.loads(CATALOG.read_text(encoding="utf-8"))
    for dataset_id, payload in payloads.items():
        item = next(row for row in datasets if row["id"] == dataset_id)
        with tempfile.TemporaryDirectory() as directory:
            source_root = Path(directory)
            (source_root / item["relativePath"]).write_bytes(payload)
            parsed = corpus.parse_dataset(source_root, item)
            entry, expected, receipt, _ = corpus.build_dataset(
                item, parsed, corpus.resolved_source_metadata(spec_doc, dataset_id)
            )
        actual = b"".join(
            gzip.decompress(path.read_bytes())
            for path in sorted(ROWS.glob(f"{dataset_id}.part-*.jsonl.gz"))
        )
        if (
            actual != expected
            or receipt != json.loads((RECEIPTS / f"{dataset_id}.receipt.json").read_bytes())
            or entry != next(row for row in catalog["datasets"] if row["id"] == dataset_id)
        ):
            raise SourceError(f"commit divergente per {dataset_id}")


def write_study(spec: dict, snapshot: dict[str, Any]) -> None:
    out = ROOT / spec["studyArtifact"]["path"]
    receipt = ROOT / spec["studyArtifact"]["receiptPath"]
    payload = json.dumps(snapshot, ensure_ascii=False, separators=(",", ":")).encode()
    out.write_bytes(payload)
    receipt.write_bytes(
        json.dumps(
            {
                "datasetId": snapshot["id"],
                "sha256": corpus.sha256_bytes(payload),
                "bytes": len(payload),
                "generatedAt": snapshot["updatedAt"],
            },
            ensure_ascii=False,
            separators=(",", ":"),
        ).encode()
    )


def check_study(spec: dict, snapshot: dict[str, Any]) -> None:
    out = ROOT / spec["studyArtifact"]["path"]
    expected = json.dumps(snapshot, ensure_ascii=False, separators=(",", ":")).encode()
    if out.read_bytes() != expected:
        raise SourceError("snapshot studio divergente")


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--print-corpus-plan", action="store_true")
    parser.add_argument("--register-corpus", action="store_true")
    parser.add_argument("--publish-corpus", action="store_true")
    parser.add_argument("--check-corpus", action="store_true")
    parser.add_argument("--write-study", action="store_true")
    parser.add_argument("--check-study", action="store_true")
    args = parser.parse_args()
    if not any(vars(args).values()):
        parser.error("specificare un'azione")

    spec = json.loads(SPEC_PATH.read_text(encoding="utf-8"))
    verified(ROOT / spec["assets"]["foiaExcel"]["path"], spec["assets"]["foiaExcel"])
    payloads = build_payloads(spec)
    snapshot = build_study_snapshot(spec, payloads)

    if args.print_corpus_plan:
        plan = {
            "metadataOverrides": metadata_overrides(spec),
            "datasets": [corpus_item_template(d, payloads[d["id"]]) for d in dataset_defs(spec)],
        }
        print(json.dumps(plan, ensure_ascii=False, indent=2))
        return 0
    if args.register_corpus:
        register_corpus(spec, payloads)
    if args.publish_corpus:
        publish_corpus(spec, payloads)
    if args.check_corpus:
        check_corpus(spec, payloads)
    if args.write_study:
        write_study(spec, snapshot)
    if args.check_study:
        check_study(spec, snapshot)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())