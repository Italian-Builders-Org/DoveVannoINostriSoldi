"""PA software licences (#886): parsing, vendor classification and source locks."""

from __future__ import annotations

import copy
import csv
import hashlib
import io
import json
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "scripts" / "etl"))

import pa_licenze_software as etl  # noqa: E402

SPEC = json.loads(etl.DEFAULT_SPEC.read_text(encoding="utf-8"))
CONV = SPEC["consip"]["assets"]["convenzioni-2024"]["headers"]
MEPA = SPEC["consip"]["assets"]["mepa-2024"]["headers"]


def conv_row(**values: str) -> dict[str, str]:
    row = dict.fromkeys(CONV, "")
    row.update({"#Anno_Riferimento": "2024", "Tipologia_Amministrazione": "COMUNI"})
    row.update(values)
    return row


def mepa_row(**values: str) -> dict[str, str]:
    row = dict.fromkeys(MEPA, "")
    row.update({"#Anno_Riferimento": "2024", "Tipologia_Amministrazione": "COMUNI"})
    row.update(values)
    return row


def encode(headers: list[str], rows: list[dict[str, str]]) -> bytes:
    buffer = io.StringIO()
    writer = csv.DictWriter(buffer, fieldnames=headers, lineterminator="\n")
    writer.writeheader()
    writer.writerows(rows)
    return buffer.getvalue().encode("latin-1")


class FixtureSpec:
    """A one-year spec whose locks match small CSVs written to a temp directory."""

    def __init__(self, conventions: list[dict[str, str]], mepa: list[dict[str, str]]) -> None:
        self.directory = tempfile.TemporaryDirectory()
        self.cache = Path(self.directory.name)
        self.spec = copy.deepcopy(SPEC)
        self.spec["consip"]["years"] = [2024]
        self.spec["consip"]["assets"] = {}
        for key, headers, rows in (("convenzioni-2024", CONV, conventions), ("mepa-2024", MEPA, mepa)):
            payload = encode(headers, rows)
            (self.cache / f"{key}.csv").write_bytes(payload)
            self.spec["consip"]["assets"][key] = {
                "url": "https://dati.consip.it/x.csv",
                "file": f"{key}.csv",
                "bytes": len(payload),
                "sha256": hashlib.sha256(payload).hexdigest(),
                "lastModified": "2026-01-01",
                "headers": headers,
            }

    def __enter__(self) -> "FixtureSpec":
        return self

    def __exit__(self, *_: object) -> None:
        self.directory.cleanup()


class AmountTests(unittest.TestCase):
    def test_comma_decimals_and_plain_euros_become_exact_cents(self) -> None:
        self.assertEqual(etl.cents("280486,82"), 28048682)
        self.assertEqual(etl.cents("1.280.486,8"), 128048680)
        self.assertEqual(etl.cents("317213453"), 31721345300)
        self.assertEqual(etl.cents(""), 0)

    def test_reversals_keep_their_sign(self) -> None:
        # Consip publishes reversals as negative amounts in the 2024 and 2025 files.
        self.assertEqual(etl.cents("-87004,8"), -8700480)

    def test_garbage_is_refused(self) -> None:
        with self.assertRaises(etl.LicenceError):
            etl.cents("n.d.")
        with self.assertRaises(etl.LicenceError):
            etl.count("3,5")


class VendorTests(unittest.TestCase):
    def test_every_published_lot_has_exactly_one_vendor(self) -> None:
        lots = {
            "FORNITURA DI PRODOTTI (SOTTOSCRIZIONI SOFTWARE OPEN SOURCE) SUSE E DEI SERVIZI CONNESSI PER LE PA": ("SUSE", True),
            "PRODOTTI OPEN SOURCE RED HAT E SERVIZI CONNESSI": ("Red Hat", True),
            "PRODOTTI VMWARE BY BROADCOM E SERVIZI CONNESSI": ("VMware (Broadcom)", False),
            "PRODOTTI VMWARE E SERVIZI CONNESSI": ("VMware (Broadcom)", False),
            "PRODOTTI SAP, RINNOVO DELLA MANUTENZIONE PER  LE LICENZE IN USO E SERVIZI CONNESSI": ("SAP", False),
            "PRODOTTI SAS E SERVIZI CONNESSI": ("SAS", False),
            "PRODOTTI CITRIX-TIBCO, RINNOVO DELLA MANUTENZIONE PER LE LICENZE IN USO E SERVIZI CONNESSI": ("Citrix-Tibco", False),
            "FORNITURA DI PRODOTTI MICROSOFT E DEI SERVIZI CONNESSI PER LE PA": ("Microsoft", False),
            "PRODOTTI ORACLE E SERVIZI CONNESSI": ("Oracle", False),
        }
        for lot, (vendor, open_source) in lots.items():
            with self.subTest(lot=lot):
                self.assertEqual(etl.lot_vendor("multibrand", lot, SPEC), {"vendor": vendor, "openSource": open_source})

    def test_microsoft_agreements_are_microsoft_whatever_the_lot(self) -> None:
        self.assertEqual(etl.lot_vendor("microsoft-ea", "LOTTO UNICO", SPEC)["vendor"], "Microsoft")

    def test_an_unknown_lot_blocks_publication(self) -> None:
        with self.assertRaises(etl.LicenceError):
            etl.lot_vendor("multibrand", "PRODOTTI SALESFORCE E SERVIZI CONNESSI", SPEC)

    def test_conventions_outside_the_perimeter_are_not_software(self) -> None:
        self.assertEqual(etl.convention_family("Microsoft Enterprise Agreement 9", SPEC), "microsoft-ea")
        self.assertEqual(etl.convention_family("PRODOTTI SOFTWARE ON PREMISE (ID2924)", SPEC), "on-premise")
        self.assertIsNone(etl.convention_family("PC DESKTOP 20", SPEC))

    def test_legal_forms_do_not_split_an_awardee(self) -> None:
        self.assertEqual(etl.normalized_vendor("ITALWARE - S.R.L."), etl.normalized_vendor("Italware srl"))
        self.assertEqual(etl.normalized_vendor("TIM S.P.A."), etl.normalized_vendor("TIM SPA"))


class ConsipTests(unittest.TestCase):
    def test_count_and_amount_rows_are_combined_and_other_conventions_excluded(self) -> None:
        rows = [
            conv_row(Convenzione="LICENZE SOFTWARE MULTIBRAND 6", Lotto="PRODOTTI ORACLE E SERVIZI CONNESSI", Numero_Ordini="3"),
            conv_row(Convenzione="LICENZE SOFTWARE MULTIBRAND 6", Lotto="PRODOTTI ORACLE E SERVIZI CONNESSI", Importo_Ordinato="1000,5"),
            conv_row(Convenzione="MICROSOFT ENTERPRISE AGREEMENT 8", Lotto="LOTTO UNICO", Importo_Ordinato="200"),
            conv_row(Convenzione="PC DESKTOP 20", Lotto="LOTTO 1", Importo_Ordinato="999", Numero_Ordini="9"),
        ]
        mepa = [mepa_row(Categoria_Abilitazione=category, Valore_economico_Ordini="10") for category in SPEC["consip"]["mepaCategories"]]
        with FixtureSpec(rows, mepa) as fixture:
            [year] = etl.consip_conventions(fixture.spec, fixture.cache)
        self.assertEqual(year["cents"], 120050)
        self.assertEqual(year["orders"], 3)
        self.assertEqual(year["allConventionsCents"], 219950)
        self.assertEqual([entry["vendor"] for entry in year["byVendor"]], ["Oracle", "Microsoft"])

    def test_mepa_without_order_counts_reports_null_not_zero(self) -> None:
        mepa = [mepa_row(Categoria_Abilitazione=category, Valore_economico_Ordini="1650") for category in SPEC["consip"]["mepaCategories"]]
        mepa.append(mepa_row(Categoria_Abilitazione="Arredi", Valore_economico_Ordini="5"))
        with FixtureSpec([], mepa) as fixture:
            [year] = etl.consip_mepa(fixture.spec, fixture.cache)
        self.assertEqual(year["cents"], 330000)
        self.assertIsNone(year["orders"])
        self.assertTrue(all(entry["orders"] is None for entry in year["byAdministrationType"]))
        self.assertEqual(year["allMepaCents"], 330500)

    def test_a_missing_mepa_category_blocks_publication(self) -> None:
        mepa = [mepa_row(Categoria_Abilitazione=SPEC["consip"]["mepaCategories"][0], Valore_economico_Ordini="1")]
        with FixtureSpec([], mepa) as fixture, self.assertRaises(etl.LicenceError):
            etl.consip_mepa(fixture.spec, fixture.cache)

    def test_a_file_that_differs_from_the_lock_is_refused(self) -> None:
        with FixtureSpec([], []) as fixture:
            path = fixture.cache / "convenzioni-2024.csv"
            path.write_bytes(path.read_bytes() + b"\n")
            with self.assertRaises(etl.LicenceError):
                etl.consip_conventions(fixture.spec, fixture.cache)


class SourceLockTests(unittest.TestCase):
    def test_every_asset_is_pinned_and_official(self) -> None:
        for key, asset in SPEC["consip"]["assets"].items():
            with self.subTest(asset=key):
                self.assertTrue(asset["url"].startswith("https://dati.consip.it/download/dataset/"))
                self.assertRegex(asset["sha256"], r"^[0-9a-f]{64}$")
                self.assertGreater(asset["bytes"], 0)
        self.assertTrue(SPEC["ipa"]["url"].startswith("https://indicepa.gov.it/"))
        self.assertEqual(SPEC["anac"]["cpvDivision"], "48")
        self.assertEqual(SPEC["siope"]["code"], "5205")

    def test_siope_code_is_read_from_the_versioned_release(self) -> None:
        siope = etl.siope_licences(SPEC)
        self.assertEqual(siope["label"], "Licenze software")
        self.assertGreater(len(siope["byYear"]), 0)
        self.assertTrue(all(year["cents"] > 0 and year["entities"] > 0 for year in siope["byYear"]))


class CpvCodeTests(unittest.TestCase):
    """ANAC rows may carry the CPV without its check digit and without a label."""

    def test_a_code_without_check_digit_joins_its_full_code_and_label(self) -> None:
        found = etl.canonical_cpv({
            "A": ("48218000-9", "PACCHETTI SOFTWARE PER LA GESTIONE DI LICENZE"),
            "B": ("48218000", ""),
            "C": ("48000000", ""),
            "D": ("48000000-8", "PACCHETTI SOFTWARE E SISTEMI DI INFORMAZIONE"),
        })
        self.assertEqual(found["B"], ("48218000-9", "PACCHETTI SOFTWARE PER LA GESTIONE DI LICENZE"))
        self.assertEqual(found["C"], ("48000000-8", "PACCHETTI SOFTWARE E SISTEMI DI INFORMAZIONE"))
        self.assertEqual(found["A"], ("48218000-9", "PACCHETTI SOFTWARE PER LA GESTIONE DI LICENZE"))

    def test_a_code_without_any_full_form_stays_as_published_and_says_so(self) -> None:
        found = etl.canonical_cpv({"A": ("48611000", ""), "B": ("48611000", "")})
        self.assertEqual(found["A"], ("48611000", etl.CPV_WITHOUT_LABEL))
        self.assertEqual(found["B"], ("48611000", etl.CPV_WITHOUT_LABEL))

    def test_conflicting_check_digits_block_publication(self) -> None:
        with self.assertRaises(etl.LicenceError):
            etl.canonical_cpv({"A": ("48218000-9", "X"), "B": ("48218000-1", "X")})

    def test_a_malformed_code_blocks_publication(self) -> None:
        with self.assertRaises(etl.LicenceError):
            etl.canonical_cpv({"A": ("4821A000-9", "X")})


AQ = SPEC["consip"]["assets"]["accordi-quadro-2024"]["headers"]


def aq_row(**values: str) -> dict[str, str]:
    row = dict.fromkeys(AQ, "")
    row.update({"#Anno_Riferimento": "2024", "Tipologia_Amministrazione": "COMUNI"})
    row.update(values)
    return row


class CloudTests(unittest.TestCase):
    """Consip Public Cloud framework agreements (#1012): subscriptions, not consulting."""

    def test_service_comes_from_the_agreement_and_consulting_is_outside(self) -> None:
        self.assertEqual(etl.cloud_service("PUBLIC CLOUD IAAS E PAAS 2", SPEC), "iaas-paas")
        self.assertEqual(etl.cloud_service("PUBLIC CLOUD SAAS - CRM 2", SPEC), "crm")
        self.assertEqual(etl.cloud_service("PUBLIC CLOUD SAAS - BUSINESS INTELLIGENCE 2 BIS (LOTTO IBM)", SPEC), "bi")
        self.assertEqual(etl.cloud_service("PUBLIC CLOUD SAAS - PRODUTTIVITÀ INDIVIDUALE E COLLABORATION 2", SPEC), "produttivita")
        self.assertIsNone(etl.cloud_service("CLOUD ENABLING 1", SPEC))
        self.assertIsNone(etl.cloud_service("SERVIZI APPLICATIVI IN OTTICA CLOUD 2", SPEC))

    def test_an_unknown_public_cloud_agreement_blocks_publication(self) -> None:
        with self.assertRaises(etl.LicenceError):
            etl.cloud_service("PUBLIC CLOUD SAAS - RISORSE UMANE 1", SPEC)

    def test_vendor_is_read_from_the_lot_or_declared_missing(self) -> None:
        self.assertEqual(etl.cloud_vendor("PUBLIC CLOUD IAAS E PAAS 2", "SERVIZI IAAS E PAAS AWS", SPEC), "Amazon Web Services")
        self.assertEqual(etl.cloud_vendor("PUBLIC CLOUD SAAS - BUSINESS INTELLIGENCE 2", "SERVIZI BI SAAS TABLEAU (SALESFORCE)", SPEC), "Salesforce")
        self.assertEqual(etl.cloud_vendor("PUBLIC CLOUD SAAS - BUSINESS INTELLIGENCE 2 BIS (LOTTO IBM)", "LOTTO UNICO", SPEC), "IBM")
        self.assertIsNone(etl.cloud_vendor("PUBLIC CLOUD IAAS E PAAS 1", "PAC1 - SERVIZI TECNOLOGICI", SPEC))

    def test_a_lot_naming_two_vendors_blocks_publication(self) -> None:
        with self.assertRaises(etl.LicenceError):
            etl.cloud_vendor("PUBLIC CLOUD IAAS E PAAS 3", "SERVIZI IAAS ORACLE E MICROSOFT", SPEC)

    def test_orders_are_summed_by_service_and_vendor(self) -> None:
        rows = [
            aq_row(Accordo_Quadro="PUBLIC CLOUD IAAS E PAAS 2", Lotto="SERVIZI IAAS E PAAS AWS", N_Ordini="2"),
            aq_row(Accordo_Quadro="PUBLIC CLOUD IAAS E PAAS 2", Lotto="SERVIZI IAAS E PAAS AWS", Valore_economico_ordini="1000,50"),
            aq_row(Accordo_Quadro="PUBLIC CLOUD IAAS E PAAS 1", Lotto="PAC1 - SERVIZI TECNOLOGICI", Valore_economico_ordini="300", N_Ordini="1"),
            aq_row(Accordo_Quadro="PUBLIC CLOUD SAAS - CRM 2", Lotto="SERVIZI SAAS CRM E MARKETING - SALESFORCE", Valore_economico_ordini="200", N_Ordini="1"),
            aq_row(Accordo_Quadro="CLOUD ENABLING 1", Lotto="SERVIZI TECNOLOGICI - PAC1", Valore_economico_ordini="999999", N_Ordini="9"),
        ]
        with FixtureSpec([], []) as fixture:
            payload = encode(AQ, rows)
            (fixture.cache / "aq.csv").write_bytes(payload)
            fixture.spec["consip"]["assets"]["accordi-quadro-2024"] = {
                **SPEC["consip"]["assets"]["accordi-quadro-2024"],
                "file": "aq.csv", "bytes": len(payload), "sha256": hashlib.sha256(payload).hexdigest(),
            }
            [year] = etl.consip_cloud(fixture.spec, fixture.cache)
        self.assertEqual(year["cents"], 150050)
        self.assertEqual(year["orders"], 4)
        self.assertEqual([(s["service"], s["cents"]) for s in year["byService"]], [("iaas-paas", 130050), ("crm", 20000)])
        self.assertEqual(
            [(v["vendor"], v["cents"]) for v in year["byVendor"]],
            [("Amazon Web Services", 100050), (None, 30000), ("Salesforce", 20000)],
        )


def cig_row(cig: str, lot: str, **values: str) -> dict[str, str]:
    row = {
        "cig": cig, "oggetto_lotto": lot, "oggetto_gara": lot, "importo_lotto": "1000.0",
        "cf_amministrazione_appaltante": "80000000001", "denominazione_amministrazione_appaltante": "UNIVERSITA DI PROVA",
        "data_pubblicazione": "2025-03-01", "tipo_scelta_contraente": "AFFIDAMENTO DIRETTO", "stato": "ATTIVO",
        "ESITO": "AGGIUDICATA", "DATA_CANCELLAZIONE": "", "FLAG_DELEGA": "0", "CF_SA_DELEGANTE": "", "cod_cpv": "48000000-8",
    }
    row.update(values)
    return row


class AiProductTests(unittest.TestCase):
    def test_products_are_named_and_homonyms_are_not(self) -> None:
        self.assertEqual(etl.ia_products(cig_row("B000000001", "LICENZE CHATGPT TEAM"), SPEC), ["openai"])
        self.assertEqual(etl.ia_products(cig_row("B000000001", "ACQUISTO LICENZE GEMINI PREMIUM"), SPEC), ["gemini"])
        self.assertEqual(etl.ia_products(cig_row("B000000001", "LICENZE CHATGPT E CLAUDE AI"), SPEC), ["openai", "claude"])
        self.assertEqual(etl.ia_products(cig_row("B000000001", "GESTIONE DELLA PISCINA COMUNALE DI SAN GEMINI"), SPEC), [])
        self.assertEqual(etl.ia_products(cig_row("B000000001", "LICENZE MICROSOFT 365 &amp; CO-PILOT"), SPEC), ["copilot"])

    def test_rows_of_the_same_cig_must_agree(self) -> None:
        rows = [cig_row("B000000001", "LICENZE CHATGPT"), cig_row("B000000001", "LICENZE CHATGPT", cod_cpv="72000000-5")]
        self.assertEqual(list(etl.ia_candidates(rows, SPEC)), ["B000000001"])
        rows.append(cig_row("B000000001", "LICENZE CHATGPT", importo_lotto="2000.0"))
        with self.assertRaises(etl.LicenceError):
            etl.ia_candidates(rows, SPEC)


def classification(**decisions: str) -> dict[str, object]:
    return {
        "classes": {"ia": "x", "misto": "x", "formazione": "x", "accordo-quadro": "x", "escluso": "x"},
        "decisions": {cig: ({"class": kind} if kind == "ia" else {"class": kind, "reason": "motivo"}) for cig, kind in decisions.items()},
    }


class AiSectionTests(unittest.TestCase):
    BUYERS = {"80000000001": "L17", "80000000002": "L6"}

    def section(self, rows, decisions, awards=None):
        candidates = etl.ia_candidates(rows, SPEC)
        return etl.ia_section(candidates, classification(**decisions), awards or {}, self.BUYERS, SPEC)

    def test_only_awarded_ai_contracts_are_summed_with_the_award_amount(self) -> None:
        rows = [
            cig_row("B000000001", "LICENZE CHATGPT TEAM", importo_lotto="1000.0"),
            cig_row("B000000002", "LICENZE COPILOT", importo_lotto="500.0", cf_amministrazione_appaltante="80000000002"),
            cig_row("B000000003", "LICENZE CHATGPT", ESITO=""),
            cig_row("B000000004", "LICENZE CHATGPT", ESITO="ANNULLATA/REVOCATA"),
            cig_row("B000000005", "LICENZE DEEPL", importo_lotto="0.0"),
            cig_row("B000000006", "LICENZE DEEPL", importo_lotto="900.0"),
            cig_row("B000000007", "MICROSOFT 365 E COPILOT", importo_lotto="7000.0"),
            cig_row("B000000008", "CORSO COPILOT", importo_lotto="300.0"),
        ]
        decisions = {f"B00000000{i}": "ia" for i in range(1, 7)} | {"B000000007": "misto", "B000000008": "formazione"}
        awards = {"B000000001": ["800.25"], "B000000006": ["850", "900"]}
        data = self.section(rows, decisions, awards)
        self.assertEqual(data["counted"], {"cents": 130025, "cigs": 2, "buyers": 2, "awardedCigs": 1, "baseCigs": 1})
        self.assertEqual(
            {entry["status"]: entry["cigs"] for entry in data["notCounted"]},
            {"senza-esito": 1, "annullato": 1, "senza-importo": 1, "importi-diversi": 1},
        )
        self.assertEqual({entry["class"]: entry["cigs"] for entry in data["byClass"]}, {"ia": 6, "misto": 1, "formazione": 1})
        self.assertEqual([(p["product"], p["cents"]) for p in data["byProduct"]], [("openai", 80025), ("copilot", 50000)])
        self.assertEqual([(g["group"], g["cents"]) for g in data["byBuyerGroup"]], [("universita", 80025), ("enti-locali", 50000)])
        self.assertEqual([c["cig"] for c in data["contracts"]], ["B000000001", "B000000002"])
        self.assertEqual(data["contracts"][0]["amountKind"], "aggiudicato")

    def test_an_unreviewed_candidate_blocks_publication(self) -> None:
        rows = [cig_row("B000000001", "LICENZE CHATGPT"), cig_row("B000000002", "LICENZE DEEPL")]
        with self.assertRaises(etl.LicenceError):
            self.section(rows, {"B000000001": "ia"})

    def test_a_decision_for_a_vanished_cig_blocks_publication(self) -> None:
        with self.assertRaises(etl.LicenceError):
            self.section([cig_row("B000000001", "LICENZE CHATGPT")], {"B000000001": "ia", "B000000009": "ia"})

    def test_an_excluded_cig_needs_a_reason(self) -> None:
        candidates = etl.ia_candidates([cig_row("B000000001", "SURFACE PRO COPILOT")], SPEC)
        bad = {"classes": classification()["classes"], "decisions": {"B000000001": {"class": "escluso"}}}
        with self.assertRaises(etl.LicenceError):
            etl.ia_section(candidates, bad, {}, self.BUYERS, SPEC)

    def test_several_products_and_buyers_outside_ipa_are_declared(self) -> None:
        rows = [cig_row("B000000001", "LICENZE CHATGPT E CLAUDE AI", cf_amministrazione_appaltante="01234567890")]
        data = self.section(rows, {"B000000001": "ia"})
        self.assertEqual(data["byProduct"][0]["product"], "piu-prodotti")
        self.assertEqual(data["byBuyerGroup"][0]["group"], "fuori-ipa")

    def test_a_framework_ceiling_is_shown_apart_and_never_summed(self) -> None:
        rows = [cig_row("B000000001", "SOLUZIONI SOFTWARE DI OPENAI", importo_lotto="30000000", ESITO="")]
        data = self.section(rows, {"B000000001": "accordo-quadro"})
        self.assertEqual(data["counted"]["cents"], 0)
        self.assertEqual(data["frameworks"][0]["cents"], 3000000000)


class BuyerGroupTests(unittest.TestCase):
    def test_every_ipa_category_belongs_to_exactly_one_group(self) -> None:
        codes = [code for group in SPEC["ia"]["buyerGroups"] for code in group["codes"]]
        self.assertEqual(len(codes), len(set(codes)))
        self.assertEqual(etl.buyer_group("L33", SPEC), "scuole")
        self.assertEqual(etl.buyer_group(None, SPEC), "fuori-ipa")
        with self.assertRaises(etl.LicenceError):
            etl.buyer_group("Z99", SPEC)

    def test_classification_file_covers_every_class_with_reasons(self) -> None:
        data = json.loads((ROOT / SPEC["ia"]["classification"]).read_text(encoding="utf-8"))
        for cig, decision in data["decisions"].items():
            with self.subTest(cig=cig):
                self.assertRegex(cig, r"^[0-9A-Z]{10}$")
                self.assertIn(decision["class"], data["classes"])
                if decision["class"] != "ia":
                    self.assertTrue(decision["reason"].strip())


if __name__ == "__main__":
    unittest.main()
