#!/usr/bin/env python3
"""Build the superbollo simulators snapshot from pinned CSV inputs.

Reads scripts/etl/specs/simulatori-superbollo.source.json, verifies SHA-256 of
each input under data/simulatori/superbollo/, and emits JSON matching
src/lib/simulatori/contract.ts. Fail-closed on hash drift, duplicate serie keys,
or a non-ipotesi parametro without fonte.
"""

from __future__ import annotations

import argparse
import csv
import hashlib
import json
import re
import sys
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[2]
GEN = ROOT / "src/data/generated"
DEFAULT_SPEC = ROOT / "scripts/etl/specs/simulatori-superbollo.source.json"
DEFAULT_OUTPUT = GEN / "simulatori-superbollo.json"
DEFAULT_RECEIPT = GEN / "simulatori-superbollo.receipt.json"
DATASET_ID = "simulatori-superbollo"
MISURA_ID = "superbollo"
ZERO_CODE_SHA = "0" * 40


class SimulatoriBuildError(Exception):
    """Pinned inputs or built model failed validation."""


def sha256_bytes(payload: bytes) -> str:
    return hashlib.sha256(payload).hexdigest()


def sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1 << 20), b""):
            digest.update(chunk)
    return digest.hexdigest()


def src_id(url: str) -> str:
    return "src_" + hashlib.sha1(url.encode("utf-8")).hexdigest()[:10]


def load_verified_spec(spec_path: Path) -> dict[str, Any]:
    spec = json.loads(spec_path.read_text(encoding="utf-8"))
    inputs = spec.get("inputs")
    if not isinstance(inputs, dict):
        raise SimulatoriBuildError("spec: inputs mancante")
    for key, meta in inputs.items():
        if not isinstance(meta, dict):
            raise SimulatoriBuildError(f"spec inputs.{key}: metadati non validi")
        rel = meta.get("path")
        expected = meta.get("sha256")
        if not rel or not expected:
            raise SimulatoriBuildError(f"spec inputs.{key}: path o sha256 mancante")
        path = ROOT / rel
        if not path.is_file():
            raise SimulatoriBuildError(f"input assente: {rel}")
        actual = sha256_file(path)
        if actual != expected:
            raise SimulatoriBuildError(
                f"hash diverso per {rel}: atteso {expected}, trovato {actual}"
            )
        meta["_abs"] = path
    return spec


def read_csv(path: Path) -> list[dict[str, str]]:
    with path.open(encoding="utf-8", newline="") as handle:
        return list(csv.DictReader(handle))


def parse_rgs_sources(path: Path) -> dict[int, str]:
    mapping: dict[int, str] = {}
    for line in path.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if not line:
            continue
        year_s, url = line.split(maxsplit=1)
        mapping[int(year_s)] = url.strip()
    return mapping


def fonte_row_to_json(row: dict[str, str]) -> dict[str, Any]:
    year_raw = (row.get("year") or "").strip()
    anno = int(year_raw) if year_raw.isdigit() else None
    return {
        "id": src_id(row["url"]),
        "titolo": row["title"],
        "editore": row.get("publisher") or None,
        "anno": anno,
        "url": row["url"],
        "tipo": row.get("type") or None,
        "affidabilita": row.get("reliability") or None,
        "datoChiave": row.get("key_figure") or None,
        "nota": row.get("notes") or None,
    }


def build_discrepanze(by_url: dict[str, dict[str, str]], rgs_2025: str, qr_url: str) -> list[dict[str, Any]]:
    testo = (
        "Nel 2025 circolano cifre diverse sul superbollo. Il Rendiconto generale dello Stato "
        "(cap. 1220 e 1221 art. 01) registra 283,9 milioni di euro riscossi in conto cassa, "
        "serie da usare come riferimento ufficiale per la riscossione ordinaria. Sommando il "
        "recupero a mezzo ruoli del cap. 1221 art. 02 (37,9 milioni nel 2025) si arriva a "
        "321,8 milioni. Quattroruote riporta 326,2 milioni (279 di tributo e 47 da recupero, "
        "fonte MEF): lo scarto rispetto alla somma RGS è di circa 4,4 milioni e non è stato "
        "verificato (arrotondamenti, altre voci o criteri diversi). Il Sole 24 Ore cita inoltre "
        "381,5 milioni dovuti su 385.021 veicoli: è un importo teorico, non incassato. "
        "Non usare il dato di stampa come serie primaria senza leggere questa nota."
    )
    if "\u2014" in testo or "\u2013" in testo:
        raise SimulatoriBuildError("testo discrepanza contiene trattino lungo")
    return [
        {
            "id": "gettito_2025",
            "titolo": "Gettito superbollo 2025: confronto tra fonti",
            "testo": testo,
            "valori": [
                {
                    "etichetta": "RGS cassa cap. 1220+1221 art. 01 (serie primaria)",
                    "mln": 283.9,
                    "fonteId": src_id(rgs_2025),
                },
                {
                    "etichetta": "RGS cassa ordinaria più ruoli art. 02 (321,8 mln)",
                    "mln": 321.8,
                    "fonteId": src_id(rgs_2025),
                },
                {
                    "etichetta": "Quattroruote (incassato secondo stampa)",
                    "mln": 326.2,
                    "fonteId": src_id(qr_url),
                },
            ],
        }
    ]


def build_snapshot(spec: dict[str, Any]) -> dict[str, Any]:
    inputs = spec["inputs"]
    fonti_csv = read_csv(inputs["fonti.csv"]["_abs"])
    by_url = {r["url"]: r for r in fonti_csv}

    def fonte_url(url: str) -> str:
        if url not in by_url:
            raise SimulatoriBuildError(f"fonte mancante in fonti.csv: {url}")
        return src_id(url)

    u = dict(
        sole="https://www.ilsole24ore.com/art/legge-bilancio-arriva-sconto-superbollo-risparmi-fino-300-euro-AJ3D7GjC",
        qr="https://www.quattroruote.it/news/burocrazia/2026/10/09/incassi_superbollo.html",
        fed="https://www.federauto.eu/2013/09/cs-il-fallimento-del-superbollo-auto-persi-dal-fisco-in-un-anno-140-milioni-di-e/",
        ae="https://www.agenziaentrate.gov.it/portale/schede/pagamenti/addizionale-erariale-sulle-tasse-automobilistiche-c.d.-superbollo-/normativa-e-prassi-versamento-superbollo-cittadini",
        aci_norma="https://aci.gov.it/approfondimento/guida-al-bollo-auto/informazioni-utili-per-tutti-gli-automobilisti/bollo-auto-addizionale-erariale-dal-2012-veicoli-oltre-185-kw-superbollo/",
        unrae="https://unrae.it/files/AnnualReportUNRAE_2025_1-126_6a33c134cdb01.pdf",
        ipt="https://autosupermarket.it/magazine/normative-auto/ipt-auto",
        bollo="https://coperturaveicolo.it/calcolo-bollo/",
        aci_rad="https://aci.gov.it//app/uploads/2026/05/Capitolo-4-2026.xlsx",
        qm="https://www.quotidianomotori.com/automobili/superbollo-soglia-200-kw/",
    )
    aci_parco = {
        2025: "https://aci.gov.it//app/uploads/2026/06/Autoritratto2025_Parco_veicolare.zip",
        2024: "https://aci.gov.it//app/uploads/2025/06/Autoritratto-2024-Parco-Veicolare.zip",
        2023: "https://aci.gov.it//app/uploads/2024/06/Autoritratto2023_Parco_veicolare.zip",
        2022: "https://aci.gov.it//app/uploads/2024/06/Consistenza_Parco_veicoli_2022.zip",
        2020: "https://aci.gov.it//app/uploads/2024/06/Autoritratto2020_Parco_veicolare.zip",
    }
    aci_prime = {
        2025: "https://aci.gov.it//app/uploads/2026/06/Autoritratto2025_Prime_Iscrizioni.zip",
        2024: "https://aci.gov.it//app/uploads/2025/06/Autoritratto-2024-Prime-Iscrizioni.zip",
        2023: "https://aci.gov.it//app/uploads/2024/06/Autoritratto_2023_Prime_iscrizioni.zip",
        2022: "https://aci.gov.it//app/uploads/2024/06/Prime_iscrizioni_veicoli_2022.zip",
        2020: "https://aci.gov.it//app/uploads/2024/06/Autoritratto2020_Prime_iscrizioni.zip",
    }
    rg = parse_rgs_sources(inputs["sources.txt"]["_abs"])
    iva_url = "https://www.normattiva.it/uri-res/N2Ls?urn:nir:presidente.repubblica:decreto:1972-10-26;633"

    misure = [
        {
            "id": MISURA_ID,
            "titolo": "Superbollo auto (addizionale erariale sopra 185 kW)",
            "descrizione": (
                "Addizionale erariale alla tassa automobilistica: 20 euro per ogni kW oltre 185 kW, "
                "con riduzioni per eta e fine dopo 20 anni. Caso: emendamento relatori alla Manovra 2027 "
                "(soglia 200 kW solo per il 2027) e abolizione."
            ),
            "stato": "in_vigore",
            "normaAttuale": (
                "DL 98/2011 art. 23 c. 21; DL 201/2011 art. 16 (L. 214/2011); "
                "D.lgs. 147/2026 art. 13 c. 2 (dal 2027 esenzioni regionali non valgono per il superbollo)"
            ),
            "riferimentoUrl": "https://github.com/Italian-Builders-Org/DoveVannoINostriSoldi/issues/1031",
        }
    ]

    raw_params: list[dict[str, Any]] = []

    def p(
        chiave: str,
        etichetta: str,
        unita: str | None,
        default: float | None,
        vmin: float | None,
        vmax: float | None,
        step: float | None,
        natura: str,
        url: str | None,
        nota: str = "",
    ) -> None:
        fonte = fonte_url(url) if url else None
        if natura != "ipotesi" and not fonte:
            raise SimulatoriBuildError(f"parametro {chiave}: fonte obbligatoria")
        raw_params.append(
            dict(
                chiave=chiave,
                etichetta=etichetta,
                unita=unita,
                valore_default=default,
                min=vmin,
                max=vmax,
                step=step,
                natura=natura,
                fonte=fonte,
                nota=nota or None,
            )
        )

    p(
        "soglia_kw",
        "Soglia superbollo",
        "kW",
        185,
        150,
        250,
        1,
        "dato",
        u["ae"],
        "Legge vigente. Emendamento 2027: 200 kW (Sole 24 Ore).",
    )
    p(
        "soglia_kw_emendamento_2027",
        "Soglia nell'emendamento dei relatori",
        "kW",
        200,
        185,
        250,
        1,
        "dato",
        u["sole"],
        "Proposta, non ancora legge; vale solo per il 2027.",
    )
    p("euro_per_kw", "Euro per kW sopra soglia", "euro/kW", 20, 0, 40, 1, "dato", u["aci_norma"])
    p(
        "fattore_anni_0_5",
        "Quota dovuta anni 0-5 dalla costruzione",
        "frazione",
        1.0,
        0,
        1,
        0.05,
        "dato",
        u["aci_norma"],
        "Anni = anno di pagamento meno anno di costruzione.",
    )
    p("fattore_anni_6_10", "Quota dovuta anni 6-10", "frazione", 0.6, 0, 1, 0.05, "dato", u["aci_norma"])
    p("fattore_anni_11_15", "Quota dovuta anni 11-15", "frazione", 0.3, 0, 1, 0.05, "dato", u["aci_norma"])
    p("fattore_anni_16_20", "Quota dovuta anni 16-20", "frazione", 0.15, 0, 1, 0.05, "dato", u["aci_norma"])
    p(
        "fattore_anni_21_piu",
        "Quota dovuta da 21 anni",
        "frazione",
        0.0,
        0,
        1,
        0.05,
        "dato",
        u["aci_norma"],
        "Esente dal 1 gennaio dell'anno che segue i 20 anni.",
    )
    p(
        "gettito_previsto_2027_mln",
        "Gettito previsto 2027 a legislazione vigente",
        "mln euro",
        310,
        250,
        400,
        1,
        "dato",
        u["sole"],
        "Assestamento 2026, L. 165/2026, come riportato dal Sole 24 Ore.",
    )
    p(
        "gettito_dovuto_2025_mln",
        "Addizionale dovuta 2025",
        "mln euro",
        381.5,
        300,
        450,
        0.1,
        "dato",
        u["sole"],
        "385.021 veicoli (ANTA e PRA).",
    )
    p(
        "gettito_versato_2025_mln",
        "Superbollo versato 2025 (serie ufficiale RGS, cap. 1220+1221 art. 01)",
        "mln euro",
        283.9,
        250,
        400,
        0.1,
        "dato",
        rg[2025],
        "Serie PRIMARIA. Rendiconto generale dello Stato 2025, riscosso in conto cassa. "
        "Esclude i ruoli (cap. 1221 art. 02: 37,9 mln di cassa).",
    )
    p(
        "gettito_accertato_2025_mln",
        "Superbollo accertato 2025 (serie ufficiale RGS, cap. 1220+1221 art. 01)",
        "mln euro",
        287.1,
        250,
        400,
        0.1,
        "dato",
        rg[2025],
        "Accertato di competenza, Rendiconto 2025.",
    )
    p(
        "gettito_ruoli_2025_mln",
        "Recupero a mezzo ruoli 2025 (RGS cap. 1221 art. 02)",
        "mln euro",
        37.9,
        0,
        100,
        0.1,
        "dato",
        rg[2025],
        "Cassa 2025. Con i ruoli il totale di cassa e 321,8 mln, vicino ai 326,2 mln di "
        "Quattroruote (differenza non spiegata, ipotesi: altre voci o arrotondamenti).",
    )
    p(
        "gettito_quattroruote_2025_mln",
        "Incassato 2025 secondo Quattroruote (MEF)",
        "mln euro",
        326.2,
        250,
        400,
        0.1,
        "dato",
        u["qr"],
        "279 di tributo e 47 da recupero (sanzioni e interessi), come riportato da Quattroruote. "
        "NON usare come serie primaria: vedi discrepanza gettito_2025.",
    )
    p("veicoli_soggetti_2025", "Veicoli soggetti nel 2025", "veicoli", 385021, 300000, 450000, 1, "dato", u["sole"])
    p("veicoli_banda_185_200", "Veicoli tra 185 e 200 kW (esentati nel 2027)", "veicoli", 81623, 50000, 120000, 1, "dato", u["sole"])
    p(
        "costo_emendamento_2027_mln",
        "Costo stimato dell'emendamento nel 2027",
        "mln euro",
        64.3,
        40,
        100,
        0.1,
        "dato",
        u["sole"],
        "Include +5% di base per veicoli prima esentati da leggi regionali (assunzione della relazione tecnica). "
        "Non include effetti sui comportamenti.",
    )
    p(
        "mancati_accertamenti_mln",
        "Minori accertamenti collegati",
        "mln euro",
        5.1,
        0,
        15,
        0.1,
        "dato",
        u["sole"],
        "64,3 + 5,1 = 69,4 milioni, il totale triennale riportato dalla stampa.",
    )
    p(
        "incremento_base_2027",
        "Incremento base imponibile dal 2027",
        "frazione",
        0.05,
        0,
        0.15,
        0.01,
        "ipotesi",
        u["sole"],
        "Ipotesi della relazione tecnica in assenza di dati regionali.",
    )
    p("iva_aliquota", "Aliquota IVA ordinaria", "frazione", 0.22, 0.22, 0.22, 0.01, "dato", iva_url, "Aliquota ordinaria, DPR 633/1972 art. 16.")
    p("ipt_euro_per_kw", "IPT: euro per kW", "euro/kW", 3.51, 3.51, 3.51, 0.01, "dato", u["ipt"], "Oltre 53 kW; sotto 150,81 euro fissi.")
    p("ipt_fisso_fino_53kw", "IPT: importo fisso fino a 53 kW", "euro", 150.81, 150.81, 150.81, 0.01, "dato", u["ipt"], "Tariffa base prima della maggiorazione provinciale.")
    p("ipt_maggiorazione", "IPT: maggiorazione provinciale", "frazione", 0.30, 0, 0.30, 0.01, "ipotesi", u["ipt"], "Quasi tutte le province applicano +30% (fonte secondaria).")
    p("bollo_euro_kw_fino_100", "Bollo regionale fino a 100 kW", "euro/kW", 2.58, 2.58, 3.0, 0.01, "dato", u["bollo"], "Tariffa base Euro 4-6; le regioni variano.")
    p("bollo_euro_kw_oltre_100", "Bollo regionale oltre 100 kW", "euro/kW", 3.87, 3.87, 4.5, 0.01, "dato", u["bollo"], "Tariffa base; le regioni variano.")
    turnover = round(2243759 / 146096, 2)
    p(
        "turnover_anni_130kw",
        "Anni di ricambio del parco sopra 130 kW",
        "anni",
        turnover,
        8,
        25,
        0.1,
        "derivato",
        aci_parco[2025],
        "Parco 2025 / prime iscrizioni 2025 sopra 130 kW (ACI). Applicato per stimare le nuove immatricolazioni sopra 185 kW: IPOTESI.",
    )
    p(
        "immatricolazioni_nuove_soggette",
        "Nuove immatricolazioni annue sopra 185 kW",
        "auto/anno",
        round(385021 / (2243759 / 146096)),
        10000,
        60000,
        100,
        "ipotesi",
        aci_prime[2025],
        "Stima: 385.021 / turnover. Nessun dato ufficiale sopra 185 kW. Controllo di ordine di grandezza: UNRAE 2025 E/F e sportive circa 37.000 (proxy).",
    )
    p(
        "immatricolazioni_nuove_banda_185_200",
        "Nuove immatricolazioni annue tra 185 e 200 kW",
        "auto/anno",
        round(81623 / (2243759 / 146096)),
        1000,
        15000,
        50,
        "ipotesi",
        aci_prime[2025],
        "Stima: 81.623 / turnover. IPOTESI.",
    )
    p(
        "prezzo_banda_185_200",
        "Prezzo medio di un'auto tra 185 e 200 kW",
        "euro",
        51511,
        30000,
        80000,
        500,
        "derivato",
        u["unrae"],
        "Approssimazione: prezzo medio ponderato 2025 del segmento D-SUV (IVA e IPT incluse). Il segmento non indica la potenza.",
    )
    p(
        "prezzo_tassate_proxy",
        "Prezzo medio di un'auto sopra i 185 kW",
        "euro",
        64990,
        40000,
        180000,
        500,
        "derivato",
        u["unrae"],
        "Approssimazione: media ponderata 2025 di D-SUV, E/F-SUV, E/F-berline e sportive (UNRAE). È una stima per difetto: le sportive costano in media 117.110 euro.",
    )
    p(
        "prezzo_alta_gamma_proxy",
        "Prezzo medio alta gamma (E/F e sportive)",
        "euro",
        107800,
        80000,
        200000,
        500,
        "derivato",
        u["unrae"],
        "Approssimazione: media ponderata 2025 di E/F-SUV, E/F-berline e sportive.",
    )
    p("kw_auto_tipo_banda", "Potenza di un'auto tipo tra 185 e 200 kW", "kW", 192.5, 185, 200, 0.5, "ipotesi", None, "Valore centrale della fascia.")
    p("kw_auto_tipo", "Potenza di un'auto tipo sopra i 185 kW", "kW", 250, 190, 600, 5, "ipotesi", None, "Valore tipico ipotizzato.")
    p(
        "elasticita",
        "Elasticità delle vendite al superbollo",
        "coefficiente",
        1.0,
        0.0,
        1.8,
        0.1,
        "ipotesi",
        u["fed"],
        "Il valore massimo, 1,8, è ricavato a titolo illustrativo dal 2012 (−35% per queste auto contro −19,8% del mercato; auto da 60.000 euro, 250 kW, 5 anni). Su quel calo pesano anche altri fattori.",
    )
    p("periodo_detenzione_anni", "Anni di superbollo considerati da chi compra", "anni", 5, 3, 10, 1, "ipotesi", None, "Valore ipotizzato.")
    p(
        "auto_estero_recuperate",
        "Auto con targa estera che tornano ogni anno",
        "auto/anno",
        0,
        0,
        20000,
        100,
        "ipotesi",
        None,
        "Non esistono dati ufficiali: il valore iniziale è 0 e puoi sceglierne un altro.",
    )
    p("orizzonte_anni", "Orizzonte di calcolo", "anni", 3, 1, 5, 1, "ipotesi", None, "Tre anni, come nella relazione tecnica.")
    p(
        "quota_iva_aggiuntiva",
        "Quota di IVA realmente aggiuntiva per ogni auto in più venduta in Italia",
        "frazione",
        0.0,
        0.0,
        1.0,
        0.05,
        "ipotesi",
        None,
        "Chi compra un'auto in più di solito rinuncia a un'altra auto o ad altre spese su cui paga già l'IVA. "
        "Con 0% l'IVA non viene contata; con 100% viene contata tutta, come se quella spesa non ci fosse stata.",
    )
    p("kw_esempio_estero", "Potenza dell'auto di esempio citata sui social", "kW", 350, 190, 600, 5, "ipotesi", None, "Esempio: Porsche 911 da 350 kW.")
    p("prezzo_esempio_estero", "Prezzo dell'auto di esempio citata sui social", "euro", 180000, 60000, 400000, 1000, "ipotesi", None, "Prezzo IVA inclusa usato nell'esempio.")
    p("auto_estero_esempio", "Auto con targa estera che tornano ogni anno (esempio)", "auto/anno", 1000, 0, 20000, 100, "ipotesi", None, "Non esistono dati ufficiali: è un valore di esempio, modificabile.")

    parametri = [
        {
            "misuraId": MISURA_ID,
            "chiave": x["chiave"],
            "etichetta": x["etichetta"],
            "unita": x["unita"],
            "valoreDefault": x["valore_default"],
            "valoreMin": x["min"],
            "valoreMax": x["max"],
            "passo": x["step"],
            "natura": x["natura"],
            "fonteId": x["fonte"],
            "nota": x["nota"],
        }
        for x in raw_params
    ]
    param_keys = [p["chiave"] for p in parametri]
    if len(set(param_keys)) != len(param_keys):
        raise SimulatoriBuildError("chiavi parametro duplicate")

    serie: list[dict[str, Any]] = []

    def add_serie(
        metrica: str,
        anno: int,
        valore: float,
        unita: str,
        perimetro: str,
        natura: str,
        url: str,
        nota: str = "",
    ) -> None:
        serie.append(
            {
                "misuraId": MISURA_ID,
                "metrica": metrica,
                "anno": anno,
                "perimetro": perimetro,
                "valore": valore,
                "unita": unita,
                "natura": natura,
                "fonteId": fonte_url(url),
                "nota": nota or None,
            }
        )

    for row in read_csv(inputs["superbollo_gettito.csv"]["_abs"]):
        voce = row["voce"]
        anno = int(row["anno"])
        val = float(row["valore_mln_euro"])
        url = row["url"]
        if voce.startswith("gettito atteso"):
            add_serie("gettito_atteso", anno, val, "mln_eur", "nazionale", "stima_fonte", url, voce)
        elif voce.startswith("incassato dallo Stato (279"):
            add_serie("gettito_incassato_stampa", anno, val, "mln_eur", "nazionale", "dato", url, voce)
        elif voce.startswith("incassato"):
            add_serie("gettito_incassato_stampa", anno, val, "mln_eur", "nazionale", "dato", url, voce)
        elif voce.startswith("dovuto"):
            add_serie("gettito_dovuto", anno, val, "mln_eur", "nazionale", "dato", url, voce)
        elif voce.startswith("previsione"):
            add_serie("gettito_previsto", anno, val, "mln_eur", "nazionale", "stima_fonte", url, voce)

    add_serie(
        "gettito_incassato_stampa_tributo",
        2025,
        279,
        "mln_eur",
        "nazionale",
        "dato",
        u["qr"],
        "quota tributo, Quattroruote",
    )
    add_serie(
        "gettito_incassato_stampa_recupero",
        2025,
        47,
        "mln_eur",
        "nazionale",
        "dato",
        u["qr"],
        "sanzioni e interessi, Quattroruote",
    )

    rendiconto_note_suffix = (
        "Rendiconto RGS, accertato di competenza. Serie primaria."
    )
    versato_suffix = "Rendiconto RGS, riscosso in conto cassa. Serie primaria."

    for row in read_csv(inputs["superbollo_rendiconto_serie.csv"]["_abs"]):
        anno = int(row["anno"])
        url = rg[anno]
        extra = (" " + row["nota"]) if row.get("nota") else ""
        add_serie(
            "superbollo_accertato_competenza",
            anno,
            round(float(row["superbollo_accertato_competenza_eur"]) / 1e6, 3),
            "mln_eur",
            "cap. 1220+1221",
            "dato",
            url,
            rendiconto_note_suffix + extra,
        )
        add_serie(
            "superbollo_versato_cassa",
            anno,
            round(float(row["superbollo_versato_cassa_eur"]) / 1e6, 3),
            "mln_eur",
            "cap. 1220+1221",
            "dato",
            url,
            versato_suffix + extra,
        )
        add_serie(
            "addizionale_cap1220_versato_cassa",
            anno,
            round(float(row["cap1220_versato_cassa_eur"]) / 1e6, 3),
            "mln_eur",
            "cap. 1220",
            "dato",
            url,
            "",
        )
        add_serie(
            "addizionale_cap1221_versato_cassa",
            anno,
            round(float(row["cap1221_versato_cassa_eur"]) / 1e6, 3),
            "mln_eur",
            "cap. 1221",
            "dato",
            url,
            "",
        )
        add_serie(
            "tassa_automobilistica_cap1218_versato_cassa",
            anno,
            round(float(row["cap1218_versato_cassa_eur_non_superbollo"]) / 1e6, 3),
            "mln_eur",
            "cap. 1218 (NON superbollo)",
            "dato",
            url,
            "Tassa automobilistica generale, non superbollo.",
        )
        if row.get("ruoli_art02_versato_cassa_eur"):
            add_serie(
                "superbollo_versato_cassa_incl_ruoli",
                anno,
                round(float(row["superbollo_versato_cassa_incl_ruoli_eur"]) / 1e6, 3),
                "mln_eur",
                "cap. 1220+1221 incl. art. 02 ruoli",
                "dato",
                url,
                "Dal 2019 articoli separati: art. 01 + art. 02.",
            )

    for row in read_csv(inputs["superbollo_ruoli_cap1221_art02.csv"]["_abs"]):
        anno = int(row["anno"])
        url = rg[anno]
        add_serie(
            "ruoli_cap1221_art02_versato_cassa",
            anno,
            round(float(row["versato_cassa_eur"]) / 1e6, 3),
            "mln_eur",
            "cap. 1221 art. 02",
            "dato",
            url,
            "Imposta riscossa a mezzo ruoli (recupero).",
        )
        add_serie(
            "ruoli_cap1221_art02_residui_fine_anno",
            anno,
            round(float(row["totale_residui_a_fine_anno_eur"]) / 1e6, 3),
            "mln_eur",
            "cap. 1221 art. 02",
            "dato",
            url,
            "Totale residui (somme ancora da riscuotere o versare) a fine anno.",
        )

    for row in read_csv(inputs["superbollo_previsioni_rendiconto.csv"]["_abs"]):
        anno = int(row["anno"])
        add_serie(
            "superbollo_previsione_rendiconto",
            anno,
            float(row["totale_mln"]),
            "mln_eur",
            "cap. 1220+1221",
            "dato",
            rg[anno],
            row["tipo_previsione"] + ". " + row["nota"],
        )

    for metrica, valore, unita, nota in [
        ("veicoli_soggetti", 385021, "veicoli", "ANTA e PRA, sopra 185 kW"),
        ("veicoli_banda_185_200", 81623, "veicoli", "esentati dall'emendamento"),
        ("veicoli_sopra_200", 303398, "veicoli", "pagano 15 kW in meno"),
    ]:
        add_serie(metrica, 2025, valore, unita, "nazionale", "dato", u["sole"], nota)

    add_serie("costo_emendamento", 2027, 64.3, "mln_eur", "nazionale", "stima_fonte", u["sole"], "minori entrate da riscossione ordinaria")
    add_serie("mancati_accertamenti", 2027, 5.1, "mln_eur", "nazionale", "stima_fonte", u["sole"], "")
    add_serie(
        "perdita_su_dovuto_2025",
        2025,
        75.4,
        "mln_eur",
        "nazionale",
        "stima_fonte",
        u["sole"],
        "19,75% di 381,5",
    )

    for row in read_csv(inputs["aci_autovetture_per_kw.csv"]["_abs"]):
        anno = int(row["anno"])
        fascia = row["fascia_kw"]
        if fascia.upper().startswith("TOTALE") or fascia.upper() == "NON DEFINITO":
            continue
        if row["tipo"] == "parco":
            add_serie(
                "parco_autovetture_per_kw",
                anno,
                float(row["numero"]),
                "veicoli",
                fascia,
                "dato",
                aci_parco[anno],
                "ACI Autoritratto",
            )
        else:
            add_serie(
                "immatricolazioni_autovetture_per_kw",
                anno,
                float(row["numero"]),
                "veicoli",
                fascia,
                "dato",
                aci_prime[anno],
                "ACI Autoritratto, prime iscrizioni",
            )

    for row in read_csv(inputs["aci_radiazioni_esportazione_autovetture.csv"]["_abs"]):
        add_serie(
            "radiazioni_per_esportazione",
            int(row["anno"]),
            float(row["radiazioni_per_esportazione"]),
            "veicoli",
            "tutte le potenze",
            "dato",
            u["aci_rad"],
            "ACI Annuario 2026 Tab. IV.25",
        )

    for row in read_csv(inputs["unrae_segmenti_immatricolazioni_prezzi.csv"]["_abs"]):
        add_serie(
            row["metrica"],
            int(row["anno"]),
            float(row["valore"]),
            row["unita"],
            row["segmento"],
            "dato",
            u["unrae"],
            "UNRAE Sintesi Statistica 2025",
        )

    filiera_rows = [
        ("variazione_immatricolazioni_sopra_185kw", -35, "pct", "nuove immatricolazioni sopra 185 kW nel 2012"),
        ("variazione_immatricolazioni_mercato", -19.8, "pct", "mercato totale 2012"),
        ("export_usato_sopra_185kw_2011", 13000, "veicoli", "circa"),
        ("export_usato_sopra_185kw_2012", 29000, "veicoli", "quasi"),
        ("perdita_complessiva_stimata", 140, "mln_eur", "2012, stima di parte"),
        ("perdita_iva", 93, "mln_eur", "2012"),
        ("perdita_superbollo", 13, "mln_eur", "2012"),
        ("perdita_bollo_regionale", 19.8, "mln_eur", "2012"),
        ("perdita_ipt", 5.2, "mln_eur", "2012"),
        ("perdita_addizionale_rca", 9, "mln_eur", "2012 circa"),
    ]
    for metrica, valore, unita, nota in filiera_rows:
        add_serie(
            "lettera_filiera_2013_" + metrica,
            2012,
            valore,
            unita,
            "nazionale",
            "stima_fonte",
            u["fed"],
            nota + " (lettera filiera al MEF, parte interessata)",
        )

    seen_serie: set[tuple[str, int, str]] = set()
    for item in serie:
        key = (item["metrica"], item["anno"], item["perimetro"])
        if key in seen_serie:
            raise SimulatoriBuildError(f"serie duplicate: {key}")
        seen_serie.add(key)

    fonti = [fonte_row_to_json(row) for row in fonti_csv]
    fonte_ids = {f["id"] for f in fonti}
    for row in parametri:
        if row["natura"] != "ipotesi" and not row["fonteId"]:
            raise SimulatoriBuildError(f"parametro {row['chiave']}: fonte mancante")
        if row["fonteId"] and row["fonteId"] not in fonte_ids:
            raise SimulatoriBuildError(f"parametro {row['chiave']}: fonte sconosciuta")
    for row in serie:
        if row["fonteId"] not in fonte_ids:
            raise SimulatoriBuildError(f"serie {row['metrica']}: fonte sconosciuta")

    discrepanze = build_discrepanze(by_url, rg[2025], u["qr"])
    for block in discrepanze:
        for val in block["valori"]:
            if val["fonteId"] not in fonte_ids:
                raise SimulatoriBuildError("discrepanza: fonte sconosciuta")

    observed = spec.get("observedAt", "2026-12-14")
    if re.fullmatch(r"\d{4}-\d{2}-\d{2}", observed):
        observed_at = f"{observed}T12:00:00+00:00"
    else:
        observed_at = observed

    return {
        "schemaVersion": 1,
        "datasetId": DATASET_ID,
        "version": spec["version"],
        "observedAt": observed_at,
        "nota": (
            "Scenari e parametri con natura ipotesi sono illustrativi e non vanno presentati come dato osservato."
        ),
        "fonti": fonti,
        "misure": misure,
        "parametri": parametri,
        "serie": serie,
        "discrepanze": discrepanze,
    }


def serialize(data: dict[str, Any]) -> bytes:
    return (json.dumps(data, ensure_ascii=False, separators=(",", ":")) + "\n").encode("utf-8")


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--spec", type=Path, default=DEFAULT_SPEC)
    parser.add_argument("--write", action="store_true")
    parser.add_argument("--code-sha", default=ZERO_CODE_SHA)
    args = parser.parse_args()
    try:
        spec = load_verified_spec(args.spec)
        data = build_snapshot(spec)
    except (SimulatoriBuildError, KeyError, ValueError) as error:
        print(f"simulatori-superbollo: {error}", file=sys.stderr)
        return 1
    payload = serialize(data)
    code_sha = args.code_sha
    if args.write:
        if not re.fullmatch(r"[0-9a-f]{40}", code_sha):
            print("simulatori-superbollo: --code-sha deve essere 40 caratteri esadecimali", file=sys.stderr)
            return 1
        GEN.mkdir(parents=True, exist_ok=True)
        DEFAULT_OUTPUT.write_bytes(payload)
        receipt = {
            "schemaVersion": 1,
            "documentPath": DEFAULT_OUTPUT.relative_to(ROOT).as_posix(),
            "codeSha": code_sha,
            "sourceSha256": sha256_bytes(payload),
            "sourceBytes": len(payload),
            "version": spec["version"],
        }
        DEFAULT_RECEIPT.write_text(json.dumps(receipt, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(
        f"simulatori-superbollo: fonti {len(data['fonti'])}, parametri {len(data['parametri'])}, "
        f"serie {len(data['serie'])}, payload {len(payload)} byte, sha256 {sha256_bytes(payload)}"
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())