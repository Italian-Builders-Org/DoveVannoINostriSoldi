"""Le leggi alla prova dei numeri (issue #945): the checks that stop a wrong or unsourced number.

Behaviour first. A measure card may only show a figure that sits, written the same
way, inside a sentence that is really in an official document pinned by SHA-256.
The number written in the sentence must be the number we store (with its "milioni"
or "miliardi"), every source must be an official https host, and a derived
indicator is computed only from facts that exist and share the declared unit.
Zero and missing stay different, and a measure without a stated legal status is
refused.
"""

from __future__ import annotations

import copy
import hashlib
import tempfile
import unittest
from pathlib import Path

import leggi

DOC = (
    "<html><body><p>Relazione tecnica. Gli oneri sono valutati in 1.234,5 milioni di euro per il 2021.</p>"
    "<p>Al 30 settembre 2025 gli investimenti ammessi a detrazione sono pari a 123,4 miliardi di euro.</p>"
    "<p>I nuclei beneficiari sono stati 1.205.000 nel 2023, il 12,5% del totale.</p>"
    "<p>Nel 2024 le erogazioni sono state pari a 0 euro.</p>"
    "<p>Effetto totale 700,0 milioni: maggiori entrate per 1.200,0 milioni e minori entrate per -500,0 milioni.</p></body></html>"
)


def write(root: Path, rel: str, body: bytes) -> dict:
    path = root / rel
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(body)
    return {"path": rel, "url": "https://www.upbilancio.it/doc", "sha256": hashlib.sha256(body).hexdigest(), "bytes": len(body),
            "owner": "Ufficio parlamentare di bilancio", "title": "Documento", "date": "2025-10-01", "license": None}


def fact(fid: str, kind: str, value, unit: str, value_text: str, phrase: str, **extra) -> dict:
    out = {"id": fid, "kind": kind, "label": fid, "period": "2023", "value": value, "unit": unit, "valueText": value_text,
           "phrase": phrase, "artefact": "doc", "page": None, "perimeter": "annuo"}
    out.update(extra)
    return out


class Base(unittest.TestCase):
    def setUp(self) -> None:
        self.tmp = tempfile.TemporaryDirectory()
        self.root = Path(self.tmp.name)
        artefact = write(self.root, ".cache/leggi/x/doc.html", DOC.encode())
        self.spec = {
            "version": "2026.1",
            "observedAt": "2026-12-05",
            "measures": [{
                "id": "misura",
                "name": "Misura di prova",
                "theme": "casa",
                "law": {"act": "DL 1/2020", "normattivaUrl": "https://www.normattiva.it/uri-res/N2Ls?urn:nir:stato:decreto.legge:2020;1",
                        "status": "abrogata", "statusAsOf": "2026-12-05", "statusNote": "Sostituita."},
                "artefacts": {"doc": artefact},
                "facts": [
                    fact("previsto", "costo-previsto", 1234.5e6, "euro", "1.234,5 milioni", "Gli oneri sono valutati in 1.234,5 milioni di euro per il 2021"),
                    fact("osservato", "costo-osservato", 123.4e9, "euro", "123,4 miliardi", "investimenti ammessi a detrazione sono pari a 123,4 miliardi di euro"),
                    fact("nuclei", "platea", 1205000, "nuclei", "1.205.000", "I nuclei beneficiari sono stati 1.205.000 nel 2023"),
                    fact("quota", "distribuzione", 12.5, "%", "12,5%", "1.205.000 nel 2023, il 12,5% del totale"),
                    fact("zero", "costo-osservato", 0, "euro", "0 euro", "Nel 2024 le erogazioni sono state pari a 0 euro"),
                ],
                "indicators": [{"id": "per-nucleo", "op": "ratio", "numerator": "osservato", "denominator": "nuclei",
                                "unit": "euro per nucleo", "label": "Rapporto di prova", "caveat": "Perimetri diversi."}],
                "rejected": [{"claim": "Costo di 200 miliardi", "source": "quotidiano", "why": "non ufficiale"}],
                "gaps": ["Nessuna valutazione d'impatto pubblicata."],
            }],
        }

    def tearDown(self) -> None:
        self.tmp.cleanup()

    def build(self, spec=None):
        return leggi.build(spec or self.spec, root=self.root)

    def broken(self):
        return copy.deepcopy(self.spec)


class Numbers(unittest.TestCase):
    def test_italian_values_with_their_scale(self) -> None:
        self.assertEqual(leggi.text_value("1.234,5 milioni"), 1234.5e6)
        self.assertEqual(leggi.text_value("123,4 miliardi"), 123.4e9)
        self.assertEqual(leggi.text_value("2,1 mld"), 2.1e9)
        self.assertEqual(leggi.text_value("150 mila"), 150_000)
        self.assertEqual(leggi.text_value("1.205.000"), 1_205_000)
        self.assertEqual(leggi.text_value("12,5%"), 12.5)
        self.assertEqual(leggi.text_value("-0,3 punti"), -0.3)
        self.assertEqual(leggi.text_value("12.853, 1 milioni"), 12853.1e6, "PDF extraction may put a space after the comma")
        self.assertTrue(leggi.DECREASE.search("ha segnato una contrazione dell'1,6 per cento"))

    def test_text_without_a_number_is_refused(self) -> None:
        with self.assertRaises(leggi.LeggiError):
            leggi.text_value("in vigore")


class Units(Base):
    def test_a_unit_that_carries_the_scale_takes_the_bare_number(self) -> None:
        spec = self.broken()
        f = spec["measures"][0]["facts"][0]
        f.update(value=1234.5, unit="milioni di euro", valueText="1.234,5")
        spec["measures"][0]["indicators"] = [{"id": "x", "op": "difference", "minuend": "osservato", "subtrahend": "previsto",
                                               "unit": "euro", "label": "x", "caveat": "x"}]
        ind = self.build(spec)["measures"][0]["indicators"][0]
        self.assertAlmostEqual(ind["value"], 123.4e9 - 1234.5e6)
        f.update(value=1234.5e6)
        with self.assertRaisesRegex(leggi.LeggiError, "previsto"):
            self.build(spec)

    def test_a_text_locator_is_kept_and_does_not_restrict_the_search(self) -> None:
        spec = self.broken()
        spec["measures"][0]["facts"][2]["page"] = "tabella 1, riga Totale"
        out = self.build(spec)["measures"][0]["facts"][2]
        self.assertIsNone(out["page"])
        self.assertEqual(out["locator"], "tabella 1, riga Totale")

    def test_a_status_fact_without_a_number_needs_no_unit(self) -> None:
        spec = self.broken()
        spec["measures"][0]["facts"].append(fact("abrogata", "stato", None, None, "0 euro", "pari a 0 euro"))
        self.assertIsNone(self.build(spec)["measures"][0]["facts"][-1]["unit"])


class Summary(Base):
    def test_every_number_in_the_summary_is_a_verified_fact(self) -> None:
        spec = self.broken()
        spec["measures"][0]["summary"] = "Nel 2023 i nuclei sono stati 1.205.000, il 12,5% del totale; costo 123,4 miliardi."
        self.assertIn("1.205.000", self.build(spec)["measures"][0]["summary"])
        spec["measures"][0]["summary"] = "Nel 2023 i nuclei sono stati 1.250.000."
        with self.assertRaisesRegex(leggi.LeggiError, "1.250.000"):
            self.build(spec)


class Signs(Base):
    def test_a_decrease_written_in_words_is_a_negative_value(self) -> None:
        spec = self.broken()
        spec["measures"][0]["artefacts"]["doc"] = write(self.root, ".cache/leggi/x/doc2.html", (DOC + "<p>Subiscono un decremento medio di circa 1.300 euro annui.</p>").encode())
        spec["measures"][0]["facts"].append(fact("calo", "distribuzione", -1300, "euro l'anno", "1.300 euro", "Subiscono un decremento medio di circa 1.300 euro annui"))
        self.assertEqual(self.build(spec)["measures"][0]["facts"][-1]["value"], -1300)
        spec["measures"][0]["artefacts"]["doc"] = write(self.root, ".cache/leggi/x/doc3.html", (DOC + "<p>Ricevono in media circa 1.300 euro annui.</p>").encode())
        spec["measures"][0]["facts"][-1]["phrase"] = "Ricevono in media circa 1.300 euro annui"
        with self.assertRaisesRegex(leggi.LeggiError, "calo"):
            self.build(spec)


class Cells(unittest.TestCase):
    def test_a_cell_fact_is_checked_against_the_workbook(self) -> None:
        from openpyxl import Workbook
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            book = Workbook()
            book.active.title = "Tavola 1"
            book["Tavola 1"]["B2"] = 1107606
            path = root / "t.xlsx"
            book.save(path)
            body = path.read_bytes()
            art = write(root, ".cache/leggi/x/t.xlsx", body)
            spec = {"version": "1", "observedAt": "2026-12-05", "measures": [{
                "id": "m", "name": "M", "law": {"act": "L", "status": "abrogata", "statusAsOf": "2026-12-05", "statusNote": "x"},
                "artefacts": {"t": art},
                "facts": [fact("n", "platea", 1107606, "nuclei", "1107606", "Tavola 1!B2", artefact="t", cell="Tavola 1!B2")]}]}
            out = leggi.build(spec, root=root)["measures"][0]["facts"][0]
            self.assertIsNone(out["quote"])
            self.assertEqual(out["cell"], "Tavola 1!B2")
            spec["measures"][0]["facts"][0].update(value=1107607, valueText="1107607")
            with self.assertRaisesRegex(leggi.LeggiError, "cella"):
                leggi.build(spec, root=root)


class Facts(Base):
    def test_a_coherent_spec_builds_and_keeps_zero(self) -> None:
        out = self.build()
        m = out["measures"][0]
        self.assertEqual({f["id"]: f["value"] for f in m["facts"]}["zero"], 0)
        self.assertEqual(m["facts"][0]["source"]["owner"], "Ufficio parlamentare di bilancio")
        self.assertNotIn("phrase", m["facts"][0], "the public payload carries the quote, not the internal key")
        self.assertEqual(m["facts"][0]["quote"], "Gli oneri sono valutati in 1.234,5 milioni di euro per il 2021")

    def test_a_phrase_that_is_not_in_the_document_stops_the_build(self) -> None:
        spec = self.broken()
        spec["measures"][0]["facts"][0]["phrase"] = "Gli oneri sono valutati in 1.334,5 milioni di euro per il 2021"
        spec["measures"][0]["facts"][0]["valueText"] = "1.334,5 milioni"
        spec["measures"][0]["facts"][0]["value"] = 1334.5e6
        with self.assertRaisesRegex(leggi.LeggiError, "previsto"):
            self.build(spec)

    def test_the_value_must_be_the_number_written_in_the_quote(self) -> None:
        spec = self.broken()
        spec["measures"][0]["facts"][1]["value"] = 123.4e6  # milioni instead of miliardi
        with self.assertRaisesRegex(leggi.LeggiError, "osservato"):
            self.build(spec)
        spec = self.broken()
        spec["measures"][0]["facts"][2]["valueText"] = "1.250.000"
        with self.assertRaisesRegex(leggi.LeggiError, "nuclei"):
            self.build(spec)

    def test_a_missing_value_stays_missing(self) -> None:
        spec = self.broken()
        spec["measures"][0]["facts"].append(fact("stato", "stato", None, "testo", "abrogata", "Relazione tecnica"))
        spec["measures"][0]["facts"][-1]["valueText"] = "Relazione tecnica"
        out = self.build(spec)
        self.assertIsNone(out["measures"][0]["facts"][-1]["value"])

    def test_locks_kinds_ids_and_hosts(self) -> None:
        spec = self.broken()
        spec["measures"][0]["artefacts"]["doc"]["sha256"] = "0" * 64
        with self.assertRaisesRegex(leggi.LeggiError, "SHA-256"):
            self.build(spec)
        spec = self.broken()
        spec["measures"][0]["artefacts"]["doc"]["bytes"] += 1
        with self.assertRaisesRegex(leggi.LeggiError, "byte"):
            self.build(spec)
        spec = self.broken()
        spec["measures"][0]["facts"][0]["kind"] = "voto-sintetico"
        with self.assertRaisesRegex(leggi.LeggiError, "tipo"):
            self.build(spec)
        spec = self.broken()
        spec["measures"][0]["facts"][1]["id"] = "previsto"
        with self.assertRaisesRegex(leggi.LeggiError, "duplicato"):
            self.build(spec)
        spec = self.broken()
        spec["measures"][0]["facts"][0]["artefact"] = "altro"
        with self.assertRaisesRegex(leggi.LeggiError, "altro"):
            self.build(spec)
        spec = self.broken()
        spec["measures"][0]["artefacts"]["doc"]["url"] = "https://www.ilsole24ore.com/x"
        with self.assertRaisesRegex(leggi.LeggiError, "ufficiale"):
            self.build(spec)
        spec = self.broken()
        spec["measures"][0]["artefacts"]["doc"]["url"] = "http://www.upbilancio.it/x"
        with self.assertRaisesRegex(leggi.LeggiError, "ufficiale"):
            self.build(spec)

    def test_a_measure_needs_its_legal_status(self) -> None:
        spec = self.broken()
        spec["measures"][0]["law"]["status"] = ""
        with self.assertRaisesRegex(leggi.LeggiError, "stato"):
            self.build(spec)
        spec["measures"][0]["law"]["status"] = "bocciata dagli elettori"
        with self.assertRaisesRegex(leggi.LeggiError, "stato"):
            self.build(spec)


class Indicators(Base):
    def test_ratio_from_two_sourced_facts(self) -> None:
        ind = self.build()["measures"][0]["indicators"][0]
        self.assertAlmostEqual(ind["value"], 123.4e9 / 1205000)
        self.assertEqual(ind["inputs"], ["osservato", "nuclei"])
        self.assertEqual(ind["caveat"], "Perimetri diversi.")

    def test_an_indicator_on_a_missing_or_unknown_fact_is_refused(self) -> None:
        spec = self.broken()
        spec["measures"][0]["indicators"][0]["denominator"] = "inesistente"
        with self.assertRaisesRegex(leggi.LeggiError, "inesistente"):
            self.build(spec)
        spec = self.broken()
        spec["measures"][0]["indicators"][0]["denominator"] = "zero"
        with self.assertRaisesRegex(leggi.LeggiError, "zero"):
            self.build(spec)

    def test_a_difference_needs_the_same_unit(self) -> None:
        spec = self.broken()
        spec["measures"][0]["indicators"] = [{"id": "scarto", "op": "difference", "minuend": "osservato", "subtrahend": "nuclei",
                                               "unit": "euro", "label": "x", "caveat": "x"}]
        with self.assertRaisesRegex(leggi.LeggiError, "unità"):
            self.build(spec)
        spec["measures"][0]["indicators"][0]["subtrahend"] = "previsto"
        ind = self.build(spec)["measures"][0]["indicators"][0]
        self.assertAlmostEqual(ind["value"], 123.4e9 - 1234.5e6)

    def test_every_indicator_states_its_caveat(self) -> None:
        spec = self.broken()
        spec["measures"][0]["indicators"][0]["caveat"] = ""
        with self.assertRaisesRegex(leggi.LeggiError, "avvertenza"):
            self.build(spec)


class Charts(Base):
    """A chart may only draw verified facts of its own measure, on one unit, and says what it cannot compare."""

    def years(self) -> dict:
        return {"id": "previsto-osservato", "type": "years", "title": "Previsto e osservato", "caveat": "Perimetri diversi.",
                "series": [{"name": "Previsto", "role": "previsto", "points": [{"year": 2021, "fact": "previsto"}]},
                           {"name": "Osservato", "role": "osservato", "points": [{"year": 2023, "fact": "osservato"}, {"year": 2024, "fact": "zero"}]}]}

    def components(self) -> dict:
        return {"id": "componenti", "type": "bars", "title": "Componenti", "caveat": "Stima ex ante.",
                "bars": [{"label": "Maggiori entrate", "fact": "entrate"}, {"label": "Minori entrate", "fact": "minori"}],
                "total": {"label": "Effetto totale", "fact": "totale"}}

    def with_components(self) -> dict:
        spec = self.broken()
        phrase = "Effetto totale 700,0 milioni: maggiori entrate per 1.200,0 milioni e minori entrate per -500,0 milioni"
        spec["measures"][0]["facts"] += [
            fact("totale", "costo-previsto", 700.0, "milioni di euro", "700,0", phrase),
            fact("entrate", "costo-previsto", 1200.0, "milioni di euro", "1.200,0", phrase),
            fact("minori", "costo-previsto", -500.0, "milioni di euro", "-500,0", phrase),
        ]
        spec["measures"][0]["charts"] = [self.components()]
        return spec

    def test_a_year_chart_draws_facts_on_their_base_unit_and_keeps_zero(self) -> None:
        spec = self.broken()
        spec["measures"][0]["charts"] = [self.years()]
        chart = self.build(spec)["measures"][0]["charts"][0]
        self.assertEqual(chart["unit"], "euro")
        self.assertEqual(chart["caveat"], "Perimetri diversi.")
        observed = chart["series"][1]["points"]
        self.assertEqual([(p["year"], p["value"], p["fact"]) for p in observed], [(2023, 123.4e9, "osservato"), (2024, 0, "zero")])
        self.assertEqual(chart["series"][0]["points"][0]["value"], 1234.5e6)

    def test_a_chart_on_a_missing_fact_mixed_units_or_the_wrong_kind_is_refused(self) -> None:
        cases = [
            (lambda c: c["series"][0]["points"][0].update(fact="inesistente"), "inesistente"),
            (lambda c: c["series"][1]["points"].append({"year": 2025, "fact": "nuclei"}), "unità"),
            (lambda c: c["series"][1]["points"].append({"year": 2025, "fact": "previsto"}), "osservato"),
            (lambda c: c["series"][1]["points"].append({"year": 2023, "fact": "zero"}), "2023"),
            (lambda c: c.update(caveat=""), "avvertenza"),
            (lambda c: c.update(type="torta"), "torta"),
        ]
        for mutate, error in cases:
            spec = self.broken()
            chart = self.years()
            mutate(chart)
            spec["measures"][0]["charts"] = [chart]
            with self.subTest(error=error), self.assertRaisesRegex(leggi.LeggiError, error):
                self.build(spec)

    def test_components_must_add_up_to_the_total_they_explain(self) -> None:
        chart = self.build(self.with_components())["measures"][0]["charts"][0]
        self.assertEqual([b["value"] for b in chart["bars"]], [1200e6, -500e6])
        self.assertEqual({b["role"] for b in chart["bars"]}, {"previsto"}, "a forecast is never drawn as an observed figure")
        self.assertEqual(chart["total"]["value"], 700e6)
        spec = self.with_components()
        spec["measures"][0]["charts"][0]["bars"][1]["fact"] = "previsto"
        with self.assertRaisesRegex(leggi.LeggiError, "non tornano"):
            self.build(spec)


class Spec(unittest.TestCase):
    def test_the_committed_spec_builds(self) -> None:
        spec = leggi.load_spec()
        if not all((leggi.ROOT / a["path"]).exists() for m in spec["measures"] for a in m["artefacts"].values()):
            self.skipTest("artefatti locali assenti (cache non versionata)")
        out = leggi.build(spec)
        self.assertGreaterEqual(len(out["measures"]), 5)
        for m in out["measures"]:
            kinds = {f["kind"] for f in m["facts"]}
            self.assertIn("costo-previsto", kinds, m["id"])


if __name__ == "__main__":
    unittest.main()
