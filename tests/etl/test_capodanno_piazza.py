"""Capodanno in piazza: classificazione degli affidamenti ANAC e classifica pro capite.

Ogni caso viene da un errore reale incontrato sui CIG del Capodanno 2025/26:
riferimenti normativi letti come anni (Siena, "D.LGS. N. 36 2023"), contratti
attuativi di un accordo quadro scambiati per pluriennali (Carpi), CIG gia'
contati nello studio sulle luminarie, contratti di sole luminarie (Jesolo), due
RdO identiche registrate lo stesso giorno (Torino) e due affidamenti con lo
stesso oggetto e importi quasi uguali (Salerno, Nuoro).
"""

from __future__ import annotations

import hashlib
import json
import sys
import tempfile
import unittest
from pathlib import Path
import unittest.mock as mock

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "scripts" / "etl"))

import capodanno_piazza as etl  # noqa: E402
import luminarie_natale as lum  # noqa: E402

COMUNI = {
    "00000000001": {"istatCode": "001001", "taxCode": "00000000001", "name": "Borgo Alto", "residentPopulation": 1000, "populationYear": 2025, "regionCode": "01"},
    "00000000002": {"istatCode": "020002", "taxCode": "00000000002", "name": "Città Sarda", "residentPopulation": 20000, "populationYear": 2025, "regionCode": "20"},
    "00000000003": {"istatCode": "003003", "taxCode": "00000000003", "name": "Città Grande", "residentPopulation": 50000, "populationYear": 2025, "regionCode": "03"},
}
LINK = "https://dati.anticorruzione.it/superset/dashboard/dettaglio_cig/?cig=B000000001"


def row(cig: str = "B000000001", oggetto: str = "CONCERTO DI CAPODANNO 2026 IN PIAZZA", *, cf: str = "00000000001",
        published: str = "2025-12-01", importo: str = "10000", **extra: str) -> dict[str, str]:
    base = {
        "cig": cig, "oggetto_gara": oggetto, "oggetto_lotto": oggetto, "importo_lotto": importo, "stato": "ATTIVO",
        "data_pubblicazione": published, "cf_amministrazione_appaltante": cf,
        "denominazione_amministrazione_appaltante": "COMUNE DI " + COMUNI.get(cf, {"name": "ENTE"})["name"].upper(),
        "FLAG_DELEGA": "0", "CF_SA_DELEGANTE": "", "DATA_CANCELLAZIONE": "", "ESITO": "AGGIUDICATA", "DURATA_PREVISTA": "",
        "tipo_scelta_contraente": "AFFIDAMENTO DIRETTO", "cod_cpv": "", "modalita_realizzazione": "CONTRATTO D'APPALTO",
    }
    base.update(extra)
    return base


def classify(r: dict[str, str], luminarie: set[str] | None = None) -> dict:
    result = etl.classify_row(r, COMUNI, {}, luminarie or set())
    assert result is not None, r["oggetto_gara"]
    return result


class ThemeTests(unittest.TestCase):
    def test_new_year_concert_is_included(self) -> None:
        result = classify(row())
        self.assertEqual(result["status"], "incluso", result["reasons"])
        self.assertEqual(result["mix"], "solo")

    def test_rows_without_new_year_are_ignored(self) -> None:
        self.assertIsNone(etl.classify_row(row(oggetto="CONCERTO DI FERRAGOSTO 2025"), COMUNI, {}, set()))

    def test_chinese_new_year_and_deadlines_are_not_new_year_eve(self) -> None:
        for oggetto in ("FESTA DEL CAPODANNO CINESE 2026", "RENDICONTAZIONE ENTRO FINE ANNO DEGLI EVENTI CULTURALI"):
            with self.subTest(oggetto=oggetto):
                result = etl.classify_row(row(oggetto=oggetto), COMUNI, {}, set())
                self.assertTrue(result is None or result["status"] == "escluso")

    def test_san_silvestro_as_a_place_is_not_new_year(self) -> None:
        self.assertIsNone(etl.classify_row(row(oggetto="LAVORI STRADA VIA SAN SILVESTRO"), COMUNI, {}, set()))

    def test_traffic_light_countdown_is_not_new_year(self) -> None:
        # Vallecrosia, Taviano, Mogliano Veneto: lanterne semaforiche "countdown".
        for oggetto in ("FORNITURA ED INSTALLAZIONE LANTERNE SEMAFORICHE COUNTDOWN",
                        "SEGNALETICA STRADALE - DISPOSITIVI COUNTDOWN - DISPOSITIVI SEMAFORICI DI ACCESSO ZTL"):
            with self.subTest(oggetto=oggetto):
                self.assertIsNone(etl.classify_row(row(oggetto=oggetto), COMUNI, {}, set()))
        self.assertEqual(classify(row(oggetto="COUNTDOWN IN PIAZZA CON DJ SET"))["status"], "incluso")

    def test_christmas_and_new_year_programme_is_mixed(self) -> None:
        result = classify(row(oggetto="EVENTI DI NATALE E CONCERTO DI CAPODANNO 2025/2026"))
        self.assertEqual(result["status"], "incluso", result["reasons"])
        self.assertEqual(result["mix"], "misto")

    def test_components_are_read_from_the_object(self) -> None:
        result = classify(row(oggetto="SERVIZIO DI SICUREZZA E STEWARD PER IL CONCERTO DI CAPODANNO 2026"))
        # Le componenti sono parole chiave dell'oggetto: qui la spesa e' la sicurezza, non il cachet.
        self.assertIn("sicurezza", result["components"])
        self.assertNotIn("pirotecnico", result["components"])


class OverlapWithLuminarieTests(unittest.TestCase):
    def test_cig_already_counted_for_christmas_lights_is_excluded(self) -> None:
        # Rimini B985037669: allestimento natalizio per il Capodanno, gia' incluso nello studio luminarie.
        result = classify(row(oggetto="ALLESTIMENTO NATALIZIO PER IL CAPODANNO PIU' LUNGO DEL MONDO"), {"B000000001"})
        self.assertEqual(result["status"], "escluso")
        self.assertIn("già nello studio luminarie", result["reasons"])

    def test_lights_only_contracts_are_excluded(self) -> None:
        for oggetto in ("NOLEGGIO LUMINARIE NATALIZIE PER LE FESTIVITA' NATALE 2025 E CAPODANNO 2026",
                        # Jesolo B8CA173798: luminarie per Natale/Capodanno ed "evento" di un'altra festa, nessuno spettacolo.
                        "NOLEGGIO DI LUMINARIE E SCENOGRAFIE ARTISTICHE LUMINOSE PER NATALE/CAPODANNO 2025/2026 ED EVENTO EQUILIUM IN FESTA 2026"):
            with self.subTest(oggetto=oggetto):
                result = classify(row(oggetto=oggetto))
                self.assertEqual(result["status"], "escluso")
                self.assertIn("solo luminarie", result["reasons"])

    def test_lights_with_a_concert_or_stage_service_stay_in(self) -> None:
        for oggetto in ("LUMINARIE E CONCERTO DI CAPODANNO 2026",
                        "ADDOBBI LUMINOSI, SERVICE AUDIO E LUCI PER EVENTO MAGIE DI FINE ANNO"):
            with self.subTest(oggetto=oggetto):
                result = classify(row(oggetto=oggetto))
                self.assertEqual(result["status"], "incluso", result["reasons"])


class SeasonTests(unittest.TestCase):
    def test_law_references_are_not_years(self) -> None:
        # Siena B9709AABFA: "D.LGS. N. 36 2023" non e' una stagione 2023 ne' un contratto pluriennale.
        for oggetto in ("PROCEDURA NEGOZIATA AI SENSI DELL'ART. 76 DEL D.LGS. N. 36 2023 PER UN EVENTO MUSICALE A CAPODANNO 2026",
                        "AFFIDAMENTO AI SENSI DEL DECRETO LEGISLATIVO N. 36 DEL 2023 E DELLA L. 120/2020 CONCERTO DI CAPODANNO 2025/2026",
                        "AFFIDAMENTO EX D.LGS. 267/2000 CONCERTO DI CAPODANNO 2026 (CIG PADRE B0D8715506)"):
            with self.subTest(oggetto=oggetto):
                result = classify(row(oggetto=oggetto))
                self.assertEqual(result["status"], "incluso", result["reasons"])

    def test_contract_under_a_framework_agreement_is_one_season(self) -> None:
        # Carpi B9AE488F72: discendente di un accordo quadro, pagato per la sola notte di Capodanno.
        for oggetto in ("NOTTE DI CAPODANNO - DISCENDENTE N. 1 ACCORDO QUADRO SERVIZI DI IDEAZIONE E REALIZZAZIONE",
                        "ACCORDO QUADRO TRIENNALE PER I SERVIZI DI STAMPA. DECIMO CONTRATTO ATTUATIVO PER L'EVENTO CAPODANNO 2026"):
            with self.subTest(oggetto=oggetto):
                result = classify(row(oggetto=oggetto))
                self.assertEqual(result["status"], "incluso", result["reasons"])

    def test_multi_year_contracts_are_excluded(self) -> None:
        for oggetto in ("DIREZIONE ARTISTICA CALICI DI SAN SILVESTRO TRIENNIO 2025-2027", "ACCORDO QUADRO EVENTI DI CAPODANNO 2025-2027"):
            with self.subTest(oggetto=oggetto):
                result = classify(row(oggetto=oggetto))
                self.assertEqual(result["status"], "escluso")

    def test_previous_new_year_is_excluded(self) -> None:
        result = classify(row(oggetto="SALDO CONCERTO DI CAPODANNO 2024/2025", published="2025-07-10"))
        self.assertEqual(result["status"], "escluso")

    def test_capodanno_with_next_year_means_this_night(self) -> None:
        self.assertEqual(classify(row(oggetto="CAPODANNO 2026 IN PIAZZA"))["status"], "incluso")


class BuyerAndAmountTests(unittest.TestCase):
    def test_non_municipal_buyers_are_excluded(self) -> None:
        # ASPO, la societa' in house di Olbia, e la RAI non sono Comuni: la loro spesa resta fuori perimetro.
        result = classify(row(cf="09999999999"))
        self.assertEqual(result["status"], "escluso")
        self.assertIn("stazione non Comune", result["reasons"])

    def test_award_replaces_base_amount(self) -> None:
        result = etl.classify_row(row(), COMUNI, {"B000000001": [{"importo_aggiudicazione": "9000"}]}, set())
        self.assertEqual((result["amount"], result["amountKind"]), ("9000", "aggiudicato"))

    def test_concessions_are_not_municipal_spending(self) -> None:
        result = classify(row(modalita_realizzazione="CONTRATTO DI CONCESSIONE DI SERVIZI"))
        self.assertEqual(result["status"], "escluso")


class BuildTests(unittest.TestCase):
    def build(self, rows: list[dict[str, str]], overrides: dict | None = None, checks: dict | None = None,
              awardees: dict | None = None) -> dict:
        return etl.build_payload(rows, COMUNI, {}, awardees or {}, set(), overrides or {}, checks or {},
                                 min_population=5000, sources={"test": True})

    def test_ranking_and_regions_are_computed_once_in_the_etl(self) -> None:
        payload = self.build([row("B000000001", importo="1000"), row("B000000002", cf="00000000002", importo="40000"),
                              row("B000000003", cf="00000000003", importo="5000", oggetto="SICUREZZA CONCERTO DI CAPODANNO 2026")])
        by_name = {c["name"]: c for c in payload["comuni"]}
        self.assertEqual(by_name["Città Sarda"]["perCapita"], "2.00")
        self.assertEqual(by_name["Borgo Alto"]["group"], "piccoli")
        regions = {r["regionCode"]: r for r in payload["regions"]}
        self.assertEqual(regions["20"]["comuniWithContracts"], 1)
        self.assertEqual(regions["20"]["total"], "40000.00")
        self.assertEqual(payload["totals"]["includedAmount"], "46000.00")

    def test_same_day_same_amount_contracts_are_suspended_as_possible_duplicates(self) -> None:
        # Torino B7E220B7C4 e B7E07DFEBE: due RdO MEPA da 650.000 euro con lo stesso oggetto, lo stesso giorno.
        payload = self.build([row("B000000001", cf="00000000003", importo="650000"),
                              row("B000000002", cf="00000000003", importo="650000", oggetto="SPETTACOLO DI CAPODANNO 2026"),
                              row("B000000003", importo="100")])
        self.assertEqual([c["name"] for c in payload["comuni"]], ["Borgo Alto"])
        self.assertEqual(payload["suspended"][0]["name"], "Città Grande")
        self.assertTrue(all("doppione" in c["note"] for c in payload["suspended"][0]["contracts"]))
        self.assertEqual(payload["totals"]["includedAmount"], "100.00")

    def test_same_object_with_nearly_equal_amounts_is_a_possible_duplicate(self) -> None:
        # Salerno B9B6B09E75 e B9B21B9E9D: stesso oggetto, 35.007 e 35.000 euro.
        payload = self.build([row("B000000001", importo="35007", published="2025-12-19"),
                              row("B000000002", importo="35000", published="2025-12-22")])
        self.assertEqual(payload["comuni"], [])
        self.assertEqual(payload["totals"]["suspendedContracts"], 2)

    def test_duplicates_are_matched_on_the_tender_object_not_the_lot_summary(self) -> None:
        # Nuoro B976EB09FA e B98D782C1C: stessa gara, lotto riassunto in modo diverso, 24.990 e 25.465 euro.
        gara = "CREAZIONE DELL'IMMAGINE COORDINATA E DELLA STAMPA PER IL CAPODANNO 2025"
        payload = self.build([row("B000000001", importo="24990", oggetto_gara=gara, oggetto_lotto=gara),
                              row("B000000002", importo="25465", published="2025-12-12", oggetto_gara=gara,
                                  oggetto_lotto="CREAZIONE DELL'IMMAGINE COORDINATA")])
        self.assertEqual(payload["totals"]["suspendedContracts"], 2)

    def test_different_amounts_with_the_same_object_are_not_duplicates(self) -> None:
        payload = self.build([row("B000000001", importo="23838"), row("B000000002", importo="11885", published="2025-12-10")])
        self.assertEqual(payload["comuni"][0]["total"], "35723.00")

    def test_override_resolves_a_flagged_duplicate(self) -> None:
        overrides = {
            "B000000001": {"decision": "include", "reason": "Oggetti diversi: bagni chimici.", "links": [LINK]},
            "B000000002": {"decision": "exclude", "reason": "Seconda RdO identica.", "links": [LINK]},
        }
        payload = self.build([row("B000000001", importo="5310"), row("B000000002", importo="5310")], overrides)
        self.assertEqual(payload["comuni"][0]["total"], "5310.00")
        self.assertEqual(payload["comuni"][0]["contracts"][0]["note"], "Oggetti diversi: bagni chimici.")
        self.assertEqual(payload["totals"]["excludedContracts"], 1)

    def test_suspended_comune_leaves_ranking_and_totals(self) -> None:
        overrides = {"B000000002": {"decision": "suspend", "reason": "Importo da verificare.", "links": [LINK]}}
        payload = self.build([row("B000000001", importo="1000", oggetto="SPETTACOLO DI CAPODANNO 2026"),
                              row("B000000002", importo="500", published="2025-12-02"),
                              row("B000000003", cf="00000000003", importo="100")], overrides)
        self.assertEqual([c["name"] for c in payload["comuni"]], ["Città Grande"])
        self.assertEqual(payload["totals"]["includedAmount"], "100.00")
        regions = {r["regionCode"]: r for r in payload["regions"]}
        self.assertEqual((regions["03"]["total"], regions["01"]["total"]), ("100.00", "0.00"))
        # Per regione la spesa per abitante ha tre decimali: 100 euro su 50.000 residenti non sono zero.
        self.assertEqual(regions["03"]["perCapita"], "0.002")

    def test_overrides_need_reason_links_and_a_known_cig(self) -> None:
        for bad in ({"B999999999": {"decision": "exclude", "reason": "x", "links": [LINK]}},
                    {"B000000001": {"decision": "exclude", "reason": "", "links": [LINK]}},
                    {"B000000001": {"decision": "exclude", "reason": "x", "links": []}},
                    {"B000000001": {"decision": "exclude", "reason": "x", "links": ["albo pretorio"]}}):
            with self.subTest(bad=bad), self.assertRaises(etl.ContractError):
                self.build([row()], bad)

    def test_checks_are_attached_to_included_contracts_only(self) -> None:
        checks = {"B000000001": {"outcome": "non verificabile", "note": "Albo non raggiungibile."}}
        payload = self.build([row()], checks=checks)
        self.assertEqual(payload["comuni"][0]["contracts"][0]["check"]["outcome"], "non verificabile")
        with self.assertRaises(etl.ContractError):
            self.build([row()], checks={"B000000009": checks["B000000001"]})
        with self.assertRaises(etl.ContractError):
            self.build([row()], checks={"B000000001": {"outcome": "forse", "note": "x"}})

    def test_natural_person_awardees_are_not_named(self) -> None:
        awardees = {"B000000001": [
            {"denominazione": "ROSSI MARIO", "codice_fiscale": "RSSMRA80A01H501U", "ruolo": ""},
            {"denominazione": "EVENTI SRL", "codice_fiscale": "01234567890", "ruolo": ""},
        ]}
        payload = self.build([row()], awardees=awardees)
        names = payload["comuni"][0]["contracts"][0]["awardees"]
        self.assertEqual(names, [{"name": "EVENTI SRL"}, {"name": None, "naturalPerson": True}])


class PinnedArchivesTests(unittest.TestCase):
    """pinned_cig_archives sceglie i mesi senza cambiare il comportamento a 12 mesi delle luminarie."""

    def setUp(self) -> None:
        self.tmp = tempfile.TemporaryDirectory()
        self.dir = Path(self.tmp.name)
        resources = []
        for month in range(1, 13):
            name = f"cig_csv_2025_{month:02d}.zip"
            payload = f"mese {month}".encode()
            (self.dir / name).write_bytes(payload)
            resources.append({"year": 2025, "fileName": name, "resourceUrl": f"https://example.org/{name}",
                              "archiveSha256": hashlib.sha256(payload).hexdigest()})
        spec = self.dir / "spec.json"
        spec.write_text(json.dumps({"resources": resources}), encoding="utf-8")
        self.patch = mock.patch.object(lum, "CIG_SPEC", spec)
        self.patch.start()

    def tearDown(self) -> None:
        self.patch.stop()
        self.tmp.cleanup()

    def test_default_still_requires_the_whole_year(self) -> None:
        self.assertEqual(len(lum.pinned_cig_archives(self.dir, 2025)), 12)
        (self.dir / "cig_csv_2025_03.zip").unlink()
        with self.assertRaises(lum.ContractError):
            lum.pinned_cig_archives(self.dir, 2025)

    def test_selected_months_only_need_those_files(self) -> None:
        (self.dir / "cig_csv_2025_03.zip").unlink()
        archives = lum.pinned_cig_archives(self.dir, 2025, months=range(7, 13))
        self.assertEqual([p.name for p, _ in archives], [f"cig_csv_2025_{m:02d}.zip" for m in range(7, 13)])

    def test_selected_months_still_check_the_sha(self) -> None:
        (self.dir / "cig_csv_2025_12.zip").write_bytes(b"altro")
        with self.assertRaises(lum.ContractError):
            lum.pinned_cig_archives(self.dir, 2025, months=[12])

    def test_unknown_months_are_rejected(self) -> None:
        for months in ([], [13], [0]):
            with self.subTest(months=months), self.assertRaises(lum.ContractError):
                lum.pinned_cig_archives(self.dir, 2026 if months == [] else 2025, months=months)


if __name__ == "__main__":
    unittest.main()
