"""The study must stop when a table, a quote or a beneficiary does not match its source."""

from __future__ import annotations

import copy
import unittest

import manovra_triennio as m


def budget_page(programme_total: str = "1.000") -> list[str]:
    return ["\n".join([
        "        Nota di Variazioni 2027 - 2029 - BILANCIO PER AZIONI",
        "                 integrato 2027           integrato 2028           integrato 2029",
        "  Tutela della salute (20)                    1.000            900            800",
        f"    Prevenzione (20.1)                        {programme_total}            900            800",
        "       Vaccini e profilassi delle             400            900            800",
        "       malattie",
        "       Controlli                              600            -              -",
        "TOTALE                                        1.000            900            800",
    ])]


class BudgetTables(unittest.TestCase):
    def test_wrapped_labels_and_dashes_are_read(self) -> None:
        mission = m.parse_azioni(budget_page())[0]
        self.assertEqual(mission["code"], 20)
        actions = mission["programmi"][0]["azioni"]
        self.assertEqual(actions[0]["label"], "Vaccini e profilassi delle malattie")
        self.assertEqual(actions[1]["v"], [600, 0, 0])

    def test_one_euro_of_difference_stops_the_build(self) -> None:
        with self.assertRaises(m.ManovraError):
            m.parse_azioni(budget_page("1.001"))

    @staticmethod
    def repayment_pages(amount: str = "300", variation: str = "<<") -> list[str]:
        head = "Spese di Oneri Inderogabili, Fattore Legislativo e adeguamento al Fabbisogno per programma (articolo 21, comma 4)"
        return ["\n".join([
            head, "   2.1 Interventi e cooperazione istituzionale      CP   1.000   <<   900   <<   800   <<", "       autonomie locali (3.1)",
            "          Spese correnti                     CP     700   <<   600   <<   500   <<",
        ]), "\n".join([
            # The programme goes on after a page break.
            head, f"          Rimborso passività finanziarie     CP     {amount}   {variation}   300   <<   300   <<",
            "   1.2 Rimborsi del debito statale (34.2)    CP   5.000   <<   <<   <<   7.000   <<",
            "          Rimborso passività finanziarie     CP   5.000   <<   <<   <<   7.000   <<",
        ])]

    def test_repaid_loans_stay_in_the_programme_that_holds_them(self) -> None:
        rows = m.parse_rimborsi(self.repayment_pages())
        self.assertEqual(rows, {"3.1": {"v": [300, 300, 300], "page": 2}, "34.2": {"v": [5000, 0, 7000], "page": 2}})
        missions = [
            {"code": 3, "programmi": [{"code": "3.1", "v": [1000, 900, 800]}]},
            {"code": 34, "programmi": [{"code": "34.1", "v": [90, 90, 90]}, {"code": "34.2", "v": [5000, 0, 7000]}]},
        ]
        m.assign_rimborsi(missions, rows, [5300, 300, 7300])
        self.assertEqual([p["rimborso"] for x in missions for p in x["programmi"]], [[300, 300, 300], [0, 0, 0], [5000, 0, 7000]])
        for total in ([5301, 300, 7300], [5000, 0, 7000]):
            with self.assertRaises(m.ManovraError):
                m.assign_rimborsi(missions, rows, total)
        with self.assertRaises(m.ManovraError):
            m.assign_rimborsi(missions[1:], rows, [5300, 300, 7300])

    def test_a_repayment_changed_by_the_chamber_is_refused(self) -> None:
        # The comparison with the Government's text takes the same repayments from both sides.
        with self.assertRaises(m.ManovraError):
            m.parse_rimborsi(self.repayment_pages(variation="50"))

    def test_categories_must_rebuild_the_printed_total(self) -> None:
        rows = [
            {"titolo": "TITOLO I", "label": "Uno", "v": [1, 2, 3]},
            {"titolo": "TITOLO I", "label": "TOTALE", "v": [1, 2, 3]},
            {"titolo": "TITOLO I", "label": "TOTALE SPESE FINALI", "v": [1, 2, 3]},
        ]
        self.assertEqual(m.check_titles(rows, "TOTALE SPESE FINALI"), [1, 2, 3])
        wrong = copy.deepcopy(rows)
        wrong[0]["v"][2] = 4
        with self.assertRaises(m.ManovraError):
            m.check_titles(wrong, "TOTALE SPESE FINALI")

    def test_last_year_must_add_up_and_name_every_line(self) -> None:
        def tables() -> dict:
            return {
                "Tav. 2.1": [("Rimborso passività finanziarie", 50, 40)],
                "Tav. A.1": [("Entrate tributarie", 30, 33), ("Entrate ricorrenti", 25, 27), ("Imposta sul valore aggiunto2", 25, 27), ("Entrate non ricorrenti", 5, 6), ("Altre tasse e imposte sugli affari", 5, 6), ("Entrate extra-tributarie", 10, 10), ("ENTRATE FINALI", 40, 43)],
                "Tav. A.2": [("Consumi intermedi", 60, 55), ("Totale spese correnti", 60, 55), ("SPESE FINALI", 60, 55)],
                "Tav. A.3": [("Tutela della salute", 60e-6, 55e-6), ("TOTALE", 60e-6, 55e-6)],
            }
        missions = [{"code": 20, "label": "Tutela della salute"}]
        spending = [{"titolo": "TITOLO I", "label": "CONSUMI INTERMEDI"}, {"titolo": "TITOLO I", "label": "TOTALE"}]
        taxes = [{"id": "1.1.2", "label": "Imposta sul valore aggiunto"}, {"id": "1.2.5", "label": "Altre tasse e imposte sugli affari"}]
        year = m.compare_last_year(tables(), missions, spending, taxes)
        self.assertEqual(year["missioni"], {"20": [60, 55]})
        self.assertEqual(year["categorieSpese"], [[60, 55], None])
        self.assertEqual(year["imposte"], {"1.1.2": [25, 27], "1.2.5": [5, 6]})
        self.assertEqual((year["entrateFinali"], year["speseFinali"], year["rimborsoDebito"]), ([40, 43], [60, 55], [50, 40]))
        for sheet, row in (("Tav. A.3", ("Tutela della salute", 61e-6, 55e-6)), ("Tav. A.2", ("Consumi intermedi", 61, 55)), ("Tav. A.1", ("Imposta sul valore aggiunto2", 26, 27))):
            wrong = tables()
            wrong[sheet] = [row if r[0] == row[0] else r for r in wrong[sheet]]
            with self.assertRaises(m.ManovraError):
                m.compare_last_year(wrong, missions, spending, taxes)
        with self.assertRaises(m.ManovraError):
            m.compare_last_year(tables(), [{"code": 21, "label": "Missione nuova"}], spending, taxes)

    def test_a_tax_followed_by_a_bare_amount_is_not_lost(self) -> None:
        # Regression: the residual "6.686.409.600" alone on a line looked like the
        # code of another title and dropped 45 billion of revenue.
        page = "\n".join([
            "STATO DI PREVISIONE DELL'ENTRATA", "Unità di",
            "1.1.13  Imposte sostitutive di imposte sui   RS   6.686.409.600   6.686.409.600   <<",
            "        6.686.409.600",
            "        redditi    CP 2027   100   -10   90   <<   100   <<   -10   90",
            "                   CP 2028   100   <<   100   <<   100   5   5   105",
            "                   CP 2029   100   <<   100   <<   100   <<   <<   100",
        ])
        row = m.parse_imposte([page])[0]
        self.assertEqual(row["label"], "Imposte sostitutive di imposte sui redditi")
        self.assertEqual(row["governo"], [90, 100, 100])
        self.assertEqual(row["camera"], [90, 105, 100])


class Paragraphs(unittest.TestCase):
    def test_paragraphs_are_split_in_order_and_hyphens_joined(self) -> None:
        commi = m.commi_index(["   1. È autorizzata la spe-\nsa di 2,5 milioni di euro\n   di cui al comma\n   12. Falso\n   2. Il fondo"])
        self.assertEqual(list(commi), ["1", "2"])
        self.assertIn("spesa di 2,5", commi["1"]["text"])

    def test_a_measure_must_say_its_amount(self) -> None:
        measure = {"comma": "1", "anni": [2.5, None, None], "quotes": ["2,5 milioni di euro"]}
        m.check_measure(measure, "è autorizzata la spesa di 2,5 milioni di euro per il 2027")
        with self.assertRaises(m.ManovraError):
            m.check_measure({**measure, "anni": [3.5, None, None]}, "la spesa di 2,5 milioni di euro")
        with self.assertRaises(m.ManovraError):
            m.check_measure({**measure, "anni": [5, None, None]}, "la spesa di 2,5 milioni di euro")
        with self.assertRaises(m.ManovraError):
            m.check_measure(measure, "la spesa di 12 milioni di euro")


class Beneficiaries(unittest.TestCase):
    ROW = {
        "odg": "34", "pagina": "1", "beneficiario": "Comune di Prova", "tipo": "comune", "categoria": "verde", "provincia": "RM", "regione": "12",
        "istat": "", "ministero": "Interno", "finalita": "Riqualificazione del parco", "generica": "0", "cent2027": "4000000", "cent2028": "",
    }

    def test_missing_year_is_not_zero(self) -> None:
        row = m.read_beneficiari([self.ROW], ["Comune di Prova 40.000 euro"])[0]
        self.assertEqual(row["cent"], [4000000, None])

    def test_amount_absent_from_the_page_is_refused(self) -> None:
        for page in ("Comune di Prova 140.000", "Comune di Prova 40.000.000", "Comune di Prova 4.000"):
            with self.assertRaises(m.ManovraError):
                m.read_beneficiari([self.ROW], [page])

    def test_contacts_and_tax_codes_never_pass(self) -> None:
        for bad in ("info@esempio.it", "C.F. 12345678901", "IT60X0542811101000000123456", "RSSMRA80A01H501U"):
            with self.assertRaises(m.ManovraError):
                m.read_beneficiari([{**self.ROW, "finalita": f"Parco {bad}"}], ["40.000"])

    def test_a_category_must_be_known_and_agree_with_the_missing_project(self) -> None:
        for change in ({"categoria": "parco"}, {"categoria": "generica"}, {"generica": "1"}):
            with self.assertRaises(m.ManovraError):
                m.read_beneficiari([{**self.ROW, **change}], ["40.000"])

    def test_map_points_match_the_rows_and_their_region(self) -> None:
        point = {"istat": "058091", "nome": "Roma", "provincia": "RM", "regione": "12", "x": "1", "y": "2"}
        rows = [{"nome": "Ente", "istat": "058091", "regione": "12"}, {"nome": "Ministero", "istat": None, "regione": None}]
        self.assertEqual(m.read_punti([point], rows)["058091"]["x"], 1.0)
        for points, people in (([], rows), ([point, {**point, "istat": "015146"}], rows), ([{**point, "regione": "03"}], rows)):
            with self.assertRaises(m.ManovraError):
                m.read_punti(points, people)


class Signatories(unittest.TestCase):
    ORDERS = [{"numero": 34, "firma": "Ada Prova", "gruppo": "Lega"}]
    PAGES = ["9/3174-bis-AR/34. Prova, Altri.   testo"]

    @staticmethod
    def roster(**change: str) -> dict:
        person = {"id": "d1_19", "lastName": "PROVA", "displayName": "Ada Prova", "groupDisplayLabel": "Lega - Salvini Premier", "officialPage": "https://www.camera.it/deputati/elenco/19-1"}
        return {"deputies": [{**person, **change}]}

    def test_first_name_and_group_come_from_the_official_roster(self) -> None:
        self.assertEqual(m.check_firmatari(self.ORDERS, self.roster(), self.PAGES), {34: "https://www.camera.it/deputati/elenco/19-1"})
        wrong = [self.roster(displayName="Ida Prova"), self.roster(groupDisplayLabel="Forza Italia"), self.roster(lastName="ALTRI"), {"deputies": self.roster()["deputies"] * 2}]
        for roster in wrong:
            with self.assertRaises(m.ManovraError):
                m.check_firmatari(self.ORDERS, roster, self.PAGES)
        with self.assertRaises(m.ManovraError):
            m.check_firmatari(self.ORDERS, self.roster(), ["9/3174-bis-AR/34. Altri, Prova."])


class NamedItems(unittest.TestCase):
    COMMI = {"5": {"page": 9, "text": "un contributo di 500 euro nel limite di 8,1 milioni di euro per l’anno 2027"}}
    ITEM = {"nome": "Strumenti", "valore": "fino a 500 €", "spesa": "8,1 mln nel 2027", "fonti": {"5": ["contributo di 500 euro", "8,1 milioni di euro"]}}

    def test_figures_shown_are_in_the_quoted_phrases(self) -> None:
        self.assertEqual(m.read_voci([self.ITEM], self.COMMI, ("nome",)), [{"nome": "Strumenti", "comma": "5", "commi": ["5"], "pagina": 9}])
        for change in ({"valore": "fino a 600 €"}, {"spesa": "81 mln"}, {"fonti": {"5": ["contributo di 500 euro"]}}, {"fonti": {"5": ["500 franchi", "8,1"]}}):
            with self.assertRaises(m.ManovraError):
                m.read_voci([{**self.ITEM, **change}], self.COMMI, ("nome",))

    TAX = {
        "gruppo": "piu", "nome": "Azioni", "testo": "L’aliquota passa dallo 0,4% allo 0,8%.", "effetto": None,
        "fonti": {"5": ["dallo 0,4 per cento allo 0,8 per cento"]},
    }
    DOSSIER = ["indice", "maggiori entrate pari a 16,1 milioni"]

    def test_a_tax_change_rests_on_the_act_or_on_the_dossier(self) -> None:
        commi = {"5": {"page": 9, "text": "passa dallo 0,4 per cento allo 0,8 per cento"}}
        cited = {"dossier": {"page": 2, "quotes": ["16,1 milioni"]}}
        row = m.read_fisco([self.TAX], commi, self.DOSSIER)[0]
        self.assertEqual((row["comma"], row["pagina"], row["paginaDossier"], row["effetto"]), ("5", 9, None, None))
        row = m.read_fisco([{**self.TAX, **cited, "effetto": "+16,1 mln"}], commi, self.DOSSIER)[0]
        self.assertEqual(row["paginaDossier"], 2)
        # A proposal the Chamber removed has no paragraph: only the dossier tells it.
        gone = {"gruppo": "tolte", "nome": "Banche", "testo": "Portava 16,1 milioni.", "fonti": {}, **cited}
        self.assertEqual([m.read_fisco([gone], commi, self.DOSSIER)[0][k] for k in ("comma", "pagina", "commi")], [None, None, []])
        wrong = [
            {**self.TAX, "testo": "L’aliquota passa dallo 0,2% allo 0,8%."},
            {**self.TAX, "nome": "Azioni sopra 500 milioni"},
            {**self.TAX, "effetto": "+16,1 mln"},
            {**self.TAX, "dossier": {"page": 1, "quotes": ["16,1 milioni"]}},
            {**self.TAX, "fonti": {}},
            {**self.TAX, "gruppo": "altro"},
            {**gone, "fonti": self.TAX["fonti"]},
        ]
        for item in wrong:
            with self.assertRaises(m.ManovraError):
                m.read_fisco([item], commi, self.DOSSIER)

    VOTE_PAGE = "   43 Nom.    ODG 9/3174-BIS-A/R/119      283   280      3    141   107   173    41 Resp.\n   44 Nom.    ODG 9/3174-BIS-A/R/120      264   256      8    129   110   146    59 Resp.\n"

    def test_a_vote_is_read_from_its_own_row_and_must_add_up(self) -> None:
        self.assertEqual(m.read_voto(self.VOTE_PAGE, 44, 120), {"numero": 44, "presenti": 264, "favorevoli": 110, "contrari": 146, "astenuti": 8, "esito": "respinto"})
        for page, vote, order in (
            (self.VOTE_PAGE, 43, 120),  # the vote on another motion
            (self.VOTE_PAGE, 45, 122),
            (self.VOTE_PAGE.replace("110   146", "111   146"), 44, 120),
            (self.VOTE_PAGE.replace("264   256", "265   256"), 44, 120),
            (self.VOTE_PAGE.replace("59 Resp.", "59 Appr."), 44, 120),  # approved with fewer votes than the majority
        ):
            with self.assertRaises(m.ManovraError):
                m.read_voto(page, vote, order)

    def test_a_missing_measure_is_missing_from_every_paragraph(self) -> None:
        m.check_absent({"1": {"text": "Ape sociale"}}, "Opzione donna")
        # The act breaks words at the end of a line and writes capitals as it likes.
        with self.assertRaises(m.ManovraError):
            m.check_absent({"1": {"text": "Ape sociale"}, "2": {"text": "la misura «Op-\n zione  Donna»"}}, "Opzione donna")

    TABLED = ["bollettino", "ALLEGATO 1\n   51.02. Tremaglia.      stico e ammette\n 52.0390. Altri.", "ALLEGATO 2\n 47.06. Ghirra."]

    def test_an_amendment_put_to_the_vote_is_in_the_annex_of_the_groups(self) -> None:
        pages = {"da": 2, "a": 2}
        self.assertTrue(m.is_segnalato(self.TABLED, pages, "51.02"))
        # A longer number, or the same number in another annex, is not the amendment.
        self.assertFalse(m.is_segnalato(self.TABLED, pages, "52.039"))
        self.assertFalse(m.is_segnalato(self.TABLED, pages, "47.06"))
        with self.assertRaises(m.ManovraError):
            m.is_segnalato(self.TABLED, {"da": 2, "a": 9}, "51.02")


class PublishedLaw(unittest.TestCase):
    """The site cites the Chamber's paragraphs: the law in the Official Gazette must carry the same amounts under the same numbers."""

    law = {"1": {"page": 1, "text": "1. È autorizzata la spesa di euro 2.100.000 per l’anno 2027."}, "2": {"page": 1, "text": "2. Il fondo è di 5 milioni di euro."}}

    def test_same_amounts_with_other_words_are_accepted(self) -> None:
        m.check_legge(self.law, 2, {"1": ["2.100.000 euro per l’anno 2027"], "2": ["pari a 5 milioni di euro"]})

    def test_a_changed_amount_or_a_moved_paragraph_stops_the_build(self) -> None:
        for cited in ({"1": ["2.200.000 euro"]}, {"2": ["2.100.000 euro"]}, {"2": ["15 milioni"]}):
            with self.assertRaises(m.ManovraError):
                m.check_legge(self.law, 2, cited)
        with self.assertRaises(m.ManovraError):
            m.check_legge(self.law, 3, {})

    def test_the_two_columns_are_read_in_order(self) -> None:
        self.assertEqual(m.due_colonne(["a", "c"], ["b", "d"]), ["a", "b", "c", "d"])


if __name__ == "__main__":
    unittest.main()
