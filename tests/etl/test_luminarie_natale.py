"""Luminarie di Natale: classificazione degli affidamenti ANAC e classifica pro capite.

Ogni caso viene da un errore reale incontrato sui CIG 2025: parole che contengono
altre parole (FESTIVITA' e ESTIV, PREVENTIVO e EVENT), nomi di luogo con SAN,
contratti su più stagioni scritti in modi diversi e Natale dell'anno precedente.
"""

from __future__ import annotations

import sys
import unittest
from decimal import Decimal
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "scripts" / "etl"))

import luminarie_natale as etl  # noqa: E402

COMUNI = {
    "00000000001": {"istatCode": "001001", "taxCode": "00000000001", "name": "Borgo Alto", "residentPopulation": 1000, "populationYear": 2024, "regionCode": "01"},
    "00000000002": {"istatCode": "002002", "taxCode": "00000000002", "name": "San Giovanni Rotondo", "residentPopulation": 20000, "populationYear": 2024, "regionCode": "16"},
    "00000000003": {"istatCode": "003003", "taxCode": "00000000003", "name": "Città Grande", "residentPopulation": 50000, "populationYear": 2024, "regionCode": "12"},
}


def row(cig: str = "B000000001", oggetto: str = "NOLEGGIO LUMINARIE NATALIZIE 2025/2026", *, cf: str = "00000000001",
        published: str = "2025-10-01", importo: str = "10000", **extra: str) -> dict[str, str]:
    base = {
        "cig": cig, "oggetto_gara": oggetto, "oggetto_lotto": oggetto, "importo_lotto": importo, "stato": "ATTIVO",
        "data_pubblicazione": published, "cf_amministrazione_appaltante": cf,
        "denominazione_amministrazione_appaltante": "COMUNE DI " + COMUNI.get(cf, {"name": "ENTE"})["name"].upper(),
        "FLAG_DELEGA": "0", "CF_SA_DELEGANTE": "", "DATA_CANCELLAZIONE": "", "ESITO": "AGGIUDICATA", "DURATA_PREVISTA": "60",
        "tipo_scelta_contraente": "AFFIDAMENTO DIRETTO", "cod_cpv": "", "_file": "cig_csv_2025_10.csv",
    }
    base.update(extra)
    return base


def classify(r: dict[str, str], awards: dict[str, list[dict[str, str]]] | None = None) -> dict:
    result = etl.classify_row(r, COMUNI, awards or {})
    assert result is not None
    return result


class ThemeTests(unittest.TestCase):
    def test_plain_christmas_lights_for_this_season_are_included(self) -> None:
        result = classify(row())
        self.assertEqual(result["status"], "incluso", result["reasons"])
        self.assertEqual(result["amount"], "10000")
        self.assertEqual(result["amountKind"], "base")

    def test_rows_without_lights_or_decorations_are_ignored(self) -> None:
        self.assertIsNone(etl.classify_row(row(oggetto="MERCATINI DI NATALE 2025"), COMUNI, {}))

    def test_misspelled_luminarie_are_recognised(self) -> None:
        self.assertEqual(classify(row(oggetto="NOLEGGIO LUMNARIE NATALIZIE 2025/2026"))["status"], "incluso")

    def test_festivita_is_not_a_summer_feast(self) -> None:
        # FESTIVITA' contiene ESTIV: non deve contare come festa estiva.
        result = classify(row(oggetto="LUMINARIE PER LE FESTIVITA' NATALIZIE 2025/2026"))
        self.assertEqual(result["status"], "incluso", result["reasons"])

    def test_preventivo_and_eventuale_are_not_events(self) -> None:
        result = classify(row(oggetto="PREVENTIVO LUMINARIE NATALIZIE ED EVENTUALE MANUTENZIONE 2025/2026"))
        self.assertEqual(result["status"], "incluso", result["reasons"])

    def test_manifestazione_di_interesse_is_a_procedure_not_an_event(self) -> None:
        result = classify(row(oggetto="MANIFESTAZIONE DI INTERESSE PER LUMINARIE NATALIZIE 2025/2026"))
        self.assertEqual(result["status"], "incluso", result["reasons"])

    def test_patron_saint_lights_are_excluded(self) -> None:
        result = classify(row(oggetto="LUMINARIE PER LA FESTA DI SAN ROCCO 2025"))
        self.assertEqual(result["status"], "escluso")

    def test_comune_name_with_san_is_not_a_feast(self) -> None:
        result = classify(row(cf="00000000002", oggetto="LUMINARIE NATALIZIE SAN GIOVANNI ROTONDO 2025/2026"))
        self.assertEqual(result["status"], "incluso", result["reasons"])

    def test_company_suffix_does_not_look_like_a_saint(self) -> None:
        result = classify(row(oggetto="LUMINARIE NATALIZIE 2025/2026 DITTA LUCI S.R.L.S. PER IL CENTRO"))
        self.assertEqual(result["status"], "incluso", result["reasons"])

    def test_mixed_objects_are_excluded(self) -> None:
        for oggetto in ("LUMINARIE NATALIZIE E MERCATINI 2025/2026", "LUMINARIE NATALIZIE ED EVENTI 2025/2026",
                        "LUMINARIE NATALIZIE E PUBBLICA ILLUMINAZIONE 2025/2026",
                        "ENERGIA ELETTRICA PER LUMINARIE NATALIZIE 2025/2026"):
            with self.subTest(oggetto=oggetto):
                self.assertEqual(classify(row(oggetto=oggetto))["status"], "escluso")


class SeasonTests(unittest.TestCase):
    def test_multi_season_contracts_are_excluded(self) -> None:
        for oggetto in ("LUMINARIE NATALIZIE TRIENNIO 2025-2027", "LUMINARIE NATALIZIE DALL' ANNO 2025 AL 2027",
                        "LUMINARIE NATALIZIE 2025/2026 E 2026/2027", "LUMINARIE NATALIZIE ANNI 2025 2026 2027"):
            with self.subTest(oggetto=oggetto):
                result = classify(row(oggetto=oggetto))
                self.assertEqual(result["status"], "escluso")
                self.assertIn("pluriennale", result["reasons"])

    def test_two_years_wording_is_held_for_review(self) -> None:
        result = classify(row(oggetto="LUMINARIE NATALIZIE ANNI 2025-2026"))
        self.assertEqual(result["status"], "escluso")
        self.assertIn("anni da verificare", result["reasons"])

    def test_previous_christmas_is_excluded(self) -> None:
        result = classify(row(oggetto="LUMINARIE NATALIZIE 2024/2025", published="2025-01-10"))
        self.assertEqual(result["status"], "escluso")
        self.assertIn("stagione 2024", result["reasons"])

    def test_early_2025_without_a_year_is_ambiguous(self) -> None:
        result = classify(row(oggetto="LUCI NATALIZIE", published="2025-01-20"))
        self.assertEqual(result["status"], "escluso")
        self.assertIn("stagione ambiguo-data", result["reasons"])

    def test_autumn_2025_without_a_year_is_this_season(self) -> None:
        result = classify(row(oggetto="LUCI NATALIZIE", published="2025-11-20"))
        self.assertEqual(result["status"], "incluso", result["reasons"])
        self.assertEqual(result["season"], "2025-implicito")

    def test_long_duration_is_excluded(self) -> None:
        self.assertEqual(classify(row(DURATA_PREVISTA="730"))["status"], "escluso")

    def test_unreadable_duration_is_excluded_not_ignored(self) -> None:
        result = classify(row(DURATA_PREVISTA="due anni"))
        self.assertEqual(result["status"], "escluso")
        self.assertIn("durata non leggibile: due anni", result["reasons"])


class BuyerAndAmountTests(unittest.TestCase):
    def test_award_replaces_the_base_amount(self) -> None:
        result = classify(row(), {"B000000001": [{"importo_aggiudicazione": "9500.50"}]})
        self.assertEqual((result["amount"], result["amountKind"]), ("9500.50", "aggiudicato"))

    def test_conflicting_awards_leave_no_amount(self) -> None:
        awards = {"B000000001": [{"importo_aggiudicazione": "9500"}, {"importo_aggiudicazione": "9600"}]}
        result = classify(row(), awards)
        self.assertEqual(result["status"], "escluso")
        self.assertIn("importo assente", result["reasons"])

    def test_non_municipal_buyers_are_excluded(self) -> None:
        result = classify(row(cf="09999999999"))
        self.assertEqual(result["status"], "escluso")
        self.assertIn("stazione non Comune", result["reasons"])

    def test_delegated_procedures_count_for_the_delegating_comune(self) -> None:
        result = classify(row(cf="09999999999", FLAG_DELEGA="1", CF_SA_DELEGANTE="00000000001"))
        self.assertEqual(result["status"], "incluso", result["reasons"])
        self.assertEqual(result["istat"], "001001")

    def test_concessions_are_not_municipal_spending(self) -> None:
        # In una concessione l'importo e' il valore del servizio, non quanto paga il Comune.
        result = classify(row(modalita_realizzazione="CONTRATTO DI CONCESSIONE DI SERVIZI E/O FORNITURE"))
        self.assertEqual(result["status"], "escluso")
        self.assertIn("concessione: importo non pagato dal Comune", result["reasons"])
        for kind in ("CONTRATTO D'APPALTO", "ACCORDO QUADRO", "ND", ""):
            self.assertEqual(classify(row(modalita_realizzazione=kind))["status"], "incluso", kind)

    def test_cancelled_or_revoked_contracts_are_excluded(self) -> None:
        self.assertEqual(classify(row(DATA_CANCELLAZIONE="2025-11-01"))["status"], "escluso")
        self.assertEqual(classify(row(ESITO="REVOCATA"))["status"], "escluso")

    def test_non_numeric_amounts_stop_the_build(self) -> None:
        with self.assertRaises(etl.ContractError):
            etl.classify_row(row(importo="dieci"), COMUNI, {})


class BuildTests(unittest.TestCase):
    def build(self, rows: list[dict[str, str]], overrides: dict | None = None) -> dict:
        return etl.build_payload(rows, COMUNI, {}, overrides or {}, min_population=5000, sources={"test": True})

    def test_duplicate_cig_with_different_data_stops_the_build(self) -> None:
        with self.assertRaises(etl.ContractError):
            self.build([row(), row(importo="20000")])

    def test_identical_duplicate_rows_are_counted_once(self) -> None:
        payload = self.build([row(), row()])
        self.assertEqual(payload["comuni"][0]["total"], "10000.00")

    def test_per_capita_sums_contracts_and_splits_by_size(self) -> None:
        payload = self.build([
            row("B000000001", importo="1000"), row("B000000002", importo="500"),
            row("B000000003", cf="00000000003", importo="100000"),
        ])
        by_name = {c["name"]: c for c in payload["comuni"]}
        self.assertEqual(by_name["Borgo Alto"]["total"], "1500.00")
        self.assertEqual(by_name["Borgo Alto"]["perCapita"], "1.50")
        self.assertEqual(by_name["Borgo Alto"]["group"], "piccoli")
        self.assertEqual(by_name["Città Grande"]["perCapita"], "2.00")
        self.assertEqual(by_name["Città Grande"]["group"], "grandi")
        self.assertEqual(payload["totals"]["includedContracts"], 3)

    def test_suspended_contracts_leave_the_ranking_but_stay_listed(self) -> None:
        overrides = {"B000000002": {"decision": "suspend", "reason": "Importo da verificare."}}
        payload = self.build([row("B000000001", importo="1000"), row("B000000002", importo="500")], overrides)
        self.assertEqual(payload["comuni"], [])
        self.assertEqual(payload["suspended"][0]["name"], "Borgo Alto")
        self.assertEqual([c["cig"] for c in payload["suspended"][0]["contracts"]], ["B000000001", "B000000002"])
        self.assertEqual(payload["suspended"][0]["contracts"][1]["note"], "Importo da verificare.")

    def test_valid_contracts_of_a_suspended_comune_stay_out_of_the_totals(self) -> None:
        overrides = {"B000000002": {"decision": "suspend", "reason": "Importo da verificare."}}
        payload = self.build([row("B000000001", importo="1000"), row("B000000002", importo="500"),
                              row("B000000003", cf="00000000003", importo="100")], overrides)
        self.assertEqual(payload["totals"]["includedContracts"], 1)
        self.assertEqual(payload["totals"]["includedAmount"], "100.00")

    def test_three_decimal_amounts_are_shown_and_summed_to_the_cent(self) -> None:
        payload = self.build([row("B000000001", importo="100.005"), row("B000000002", importo="100.005")])
        contract = payload["comuni"][0]["contracts"][0]
        self.assertEqual((contract["amount"], contract["amountSource"]), ("100.01", "100.005"))
        self.assertEqual(payload["comuni"][0]["total"], "200.02")

    def test_overrides_must_name_known_contracts(self) -> None:
        with self.assertRaises(etl.ContractError):
            self.build([row()], {"B999999999": {"decision": "exclude", "reason": "x"}})

    def test_overrides_need_a_reason(self) -> None:
        with self.assertRaises(etl.ContractError):
            self.build([row()], {"B000000001": {"decision": "exclude", "reason": ""}})

    def test_include_override_reinstates_a_contract(self) -> None:
        overrides = {"B000000001": {"decision": "include", "reason": "Luci d'Artista: nome della manifestazione."}}
        payload = self.build([row(oggetto="LUCI D'ARTISTA EVENTO NATALE 2025/2026")], overrides)
        self.assertEqual(payload["comuni"][0]["contracts"][0]["note"], "Luci d'Artista: nome della manifestazione.")

    # ANAC registra un solo importo per CIG: nelle gare con opzione di rinnovo include anche l'anno
    # successivo (Peschiera del Garda, CIG B895646810: 212.930 € in ANAC, 109.465 € per il 2025/26
    # nella determina). Il valore corretto entra solo da una determina citata, mai a mano libera.
    ACT = "https://example.org/determina-757.pdf"

    def test_amount_from_the_act_replaces_the_anac_amount(self) -> None:
        overrides = {"B000000001": {"decision": "include", "amount": "4000.00", "act": self.ACT,
                                    "reason": "Il resto dell'importo ANAC è l'opzione di rinnovo 2026/27."}}
        payload = self.build([row("B000000001", importo="10000")], overrides)
        contract = payload["comuni"][0]["contracts"][0]
        self.assertEqual((contract["amount"], contract["amountKind"]), ("4000.00", "determina"))
        self.assertEqual((contract["anacAmount"], contract["act"]), ("10000.00", self.ACT))
        self.assertEqual(payload["comuni"][0]["total"], "4000.00")
        self.assertEqual(payload["totals"]["includedAmount"], "4000.00")

    def test_amount_override_needs_the_act_link(self) -> None:
        with self.assertRaises(etl.ContractError):
            self.build([row()], {"B000000001": {"decision": "include", "amount": "4000.00", "reason": "x"}})
        with self.assertRaises(etl.ContractError):
            self.build([row()], {"B000000001": {"decision": "include", "amount": "4000.00", "act": "determina 757", "reason": "x"}})

    def test_amount_override_must_be_a_positive_amount_on_an_included_contract(self) -> None:
        # "20000.00" supera l'importo ANAC di 10.000: una determina può solo togliere il rinnovo, non aggiungere.
        for bad in ("0", "-5", "quattromila", "4000,00", "20000.00"):
            with self.subTest(bad=bad), self.assertRaises(etl.ContractError):
                self.build([row()], {"B000000001": {"decision": "include", "amount": bad, "act": self.ACT, "reason": "x"}})
        with self.assertRaises(etl.ContractError):
            self.build([row()], {"B000000001": {"decision": "exclude", "amount": "4000.00", "act": self.ACT, "reason": "x"}})

    def test_exclusion_reasons_are_counted(self) -> None:
        payload = self.build([row("B000000001"), row("B000000002", oggetto="LUMINARIE NATALIZIE TRIENNIO 2025-2027")])
        self.assertEqual(payload["totals"]["excludedContracts"], 1)
        self.assertEqual(payload["totals"]["exclusionReasons"]["pluriennale"], 1)


class ReadmeNumbersTests(unittest.TestCase):
    def test_decimal_rounding_is_half_up_to_the_cent(self) -> None:
        self.assertEqual(etl.money(Decimal("1.005")), "1.01")
        self.assertEqual(etl.money(Decimal("2")), "2.00")


if __name__ == "__main__":
    unittest.main()
