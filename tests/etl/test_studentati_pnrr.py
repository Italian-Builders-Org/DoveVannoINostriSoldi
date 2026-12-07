"""Studentati PNRR (issue #971): the checks that stop a wrong or unsourced number.

Behaviour first. The MUR portal ships its data as JavaScript files: they must be
read as data and never run, so anything that looks like code is refused. Every
artefact is pinned by bytes and SHA-256; a rule quoted on the page must really be
on the page of the PDF we cite; the Allegato B rows must satisfy their own
arithmetic (fuori sede minus offerta equals non coperti); a declared total that
no longer comes out of the documents stops the build; and a name that could be a
natural person is never shown.
"""

from __future__ import annotations

import hashlib
import struct
import tempfile
import unittest
from pathlib import Path

import studentati_pnrr as s


def artefact(root: Path, name: str, body: bytes) -> dict:
    path = root / name
    path.write_bytes(body)
    return {"path": name, "url": "https://www.mur.gov.it/x", "sha256": hashlib.sha256(body).hexdigest(), "bytes": len(body)}


class PortalParsing(unittest.TestCase):
    def test_reads_a_data_literal_with_bare_keys_and_trailing_commas(self) -> None:
        source = 'window.DATI = {Lazio: {elenco: [{codice: "DM481/000001", nome: "A, b: c", posti: 20,},],},};'
        self.assertEqual(s.js_object(source, "DATI"), {"Lazio": {"elenco": [{"codice": "DM481/000001", "nome": "A, b: c", "posti": 20}]}})

    def test_refuses_code_instead_of_data(self) -> None:
        for body in ('{a: (function(){return 1})()}', '{a: x => 1}', '{a: fetch("u")}', "{a: 'x'}"):
            with self.subTest(body=body), self.assertRaises(s.StudentatiError):
                s.js_object("window.DATI = " + body + ";", "DATI")

    def test_missing_variable_is_an_error(self) -> None:
        with self.assertRaises(s.StudentatiError):
            s.js_object("window.ALTRO = {};", "DATI")


class Cleaning(unittest.TestCase):
    def test_names_end_on_one_line_without_control_characters(self) -> None:
        row = s.clean({"codice": "X", "nome": "Residenza \x93F. MARCONE\x94,  sito", "ente": "S.D.S. \r\nRESET srl", "posti": 20})
        self.assertEqual(row["nome"], "Residenza “F. MARCONE”, sito")
        self.assertEqual(row["ente"], "S.D.S. RESET srl")
        self.assertEqual(row["posti"], 20)


class LockedArtefacts(unittest.TestCase):
    def setUp(self) -> None:
        self.tmp = tempfile.TemporaryDirectory()
        self.root = Path(self.tmp.name)

    def tearDown(self) -> None:
        self.tmp.cleanup()

    def test_changed_bytes_are_refused(self) -> None:
        entry = artefact(self.root, "a.js", b"uno")
        (self.root / "a.js").write_bytes(b"due")
        with self.assertRaisesRegex(s.StudentatiError, "SHA-256"):
            s.Artefacts({"artefacts": {"a": entry}}, self.root).raw("a")

    def test_missing_file_and_undeclared_key_are_refused(self) -> None:
        entry = artefact(self.root, "a.js", b"uno")
        (self.root / "a.js").unlink()
        art = s.Artefacts({"artefacts": {"a": entry}}, self.root)
        with self.assertRaisesRegex(s.StudentatiError, "assente"):
            art.raw("a")
        with self.assertRaisesRegex(s.StudentatiError, "non dichiarato"):
            art.raw("b")


class AllegatoB(unittest.TestCase):
    TEXT = "Fabbisogno di posti letto in residenze per studenti\ncopertura fuorisede al 20%\nMilano 7717 128.859 121.142 18.055\nCosenza 2329 10.692 8.363 5.155\nBolzano 0 1.000 1.000 n.d.\n"

    def test_keeps_the_published_value_and_recomputes_the_formula(self) -> None:
        rows = {r["territorio"]: r for r in s.parse_allegato_b(self.TEXT, expected=3)}
        self.assertEqual(rows["Milano"]["fabbisogno"], 18055)
        self.assertEqual(rows["Milano"]["fabbisognoFormula"], 18055)
        # Cosenza: the MUR table says 5.155 but 20% of 10.692 is below the 2.329 beds already offered.
        self.assertEqual(rows["Cosenza"]["fabbisogno"], 5155)
        self.assertEqual(rows["Cosenza"]["fabbisognoFormula"], 0)
        # n.d. stays missing, never zero.
        self.assertIsNone(rows["Bolzano"]["fabbisogno"])
        self.assertIsNone(rows["Bolzano"]["fabbisognoFormula"])

    def test_inconsistent_row_stops_the_build(self) -> None:
        with self.assertRaisesRegex(s.StudentatiError, "non coperti"):
            s.parse_allegato_b(self.TEXT.replace("121.142", "121.000"), expected=3)

    def test_wrong_row_count_stops_the_build(self) -> None:
        with self.assertRaises(s.StudentatiError):
            s.parse_allegato_b(self.TEXT)


class CdpList(unittest.TestCase):
    def test_reads_every_clp_and_refuses_a_duplicate(self) -> None:
        flat = "Elenco interventi ammessi al contributo AV026/000001 Mezzogiorno CAMPANIA 399.333,20 € 20 AV026/000002 360.000,00 18"
        rows = s.parse_cdp(flat)
        self.assertEqual(rows["AV026/000001"], {"importo": 399333.2, "posti": 20, "area": "Mezzogiorno"})
        self.assertEqual(rows["AV026/000002"]["posti"], 18)
        with self.assertRaisesRegex(s.StudentatiError, "ripetuto"):
            s.parse_cdp(flat + " AV026/000002 360.000,00 18")

    def test_a_clp_that_cannot_be_read_stops_the_build(self) -> None:
        with self.assertRaisesRegex(s.StudentatiError, "non letti"):
            s.parse_cdp("Elenco interventi ammessi al contributo AV026/000001 importo illeggibile")


class Shapefile(unittest.TestCase):
    def test_centroid_of_a_square_with_a_hole(self) -> None:
        outer = [(0, 0), (0, 10), (10, 10), (10, 0), (0, 0)]  # clockwise: outer ring
        hole = [(6, 6), (8, 6), (8, 8), (6, 8), (6, 6)]  # counter-clockwise: hole
        points = outer + hole
        content = struct.pack("<i4d", 5, 0, 0, 10, 10) + struct.pack("<ii", 2, len(points)) + struct.pack("<2i", 0, len(outer))
        content += b"".join(struct.pack("<2d", *p) for p in points)
        record = struct.pack(">ii", 1, len(content) // 2) + content
        (cx, cy), = s.read_shp_centroids(b"\0" * 100 + record)
        # Square area 100 centred at 5, hole area 4 centred at 7: (500 - 28) / 96.
        self.assertAlmostEqual(cx, 472 / 96)
        self.assertAlmostEqual(cy, 472 / 96)


class Rules(unittest.TestCase):
    def test_a_quote_missing_from_its_page_stops_the_build(self) -> None:
        class Fake:
            def pages(self, key):
                return ["Articolo 1. Immobili situati   all’interno\n del capoluogo."]

        rule = {"id": "r", "label": "L", "artefact": "dm", "page": 1, "quote": "situati all’interno del capoluogo"}
        self.assertEqual(s.check_quotes({"rules": [rule]}, Fake())[0]["id"], "r")
        with self.assertRaisesRegex(s.StudentatiError, "citazione"):
            s.check_quotes({"rules": [dict(rule, quote="fuori dal capoluogo")]}, Fake())
        with self.assertRaisesRegex(s.StudentatiError, "pagina"):
            s.check_quotes({"rules": [dict(rule, page=2)]}, Fake())

    def test_a_declared_total_that_changes_stops_the_build(self) -> None:
        sections = {"summary": {"posti": 63192, "stati": {"posti-disponibili": 3561}}}
        s.run_checks({"summary.posti": 63192, "summary.stati.posti-disponibili": 3561}, sections)
        with self.assertRaisesRegex(s.StudentatiError, "invece di"):
            s.run_checks({"summary.posti": 63000}, sections)
        with self.assertRaisesRegex(s.StudentatiError, "assente"):
            s.run_checks({"summary.comuni": 1}, sections)
        with self.assertRaisesRegex(s.StudentatiError, "senza controlli"):
            s.run_checks({}, sections)


class Privacy(unittest.TestCase):
    def test_only_legal_entities_are_named(self) -> None:
        self.assertEqual(s.entity_label("CAMPUS X S.R.L."), "CAMPUS X S.R.L.")
        self.assertEqual(s.entity_label("Università degli Studi di Salerno"), "Università degli Studi di Salerno")
        self.assertIsNone(s.entity_label("ROSSI MARIO"))
        self.assertIsNone(s.entity_label(None))

    def test_public_entities(self) -> None:
        self.assertTrue(s.public_entity("ADISURC AZIENDA PER DIRITTO ALLO STUDIO"))
        self.assertTrue(s.public_entity("Comune di Bari"))
        self.assertFalse(s.public_entity("PRO HABITARE S.R.L."))


class Contract(unittest.TestCase):
    def test_columns_match_the_typescript_reader(self) -> None:
        import re
        ts = (Path(__file__).resolve().parents[2] / "src/lib/studentati-pnrr.ts").read_text(encoding="utf-8")
        block = re.search(r"INTERVENTION_COLUMNS = \[(.*?)\] as const", ts, re.S).group(1)
        self.assertEqual(tuple(re.findall(r'"(\w+)"', block)), s.INTERVENTION_COLUMNS)


class Names(unittest.TestCase):
    def test_homonyms_and_bilingual_names(self) -> None:
        rows = [
            {"pro_com": "1", "name": "Paternò", "uts": 1, "capoluogo": False, "x": 0, "y": 0},
            {"pro_com": "2", "name": "Paterno", "uts": 2, "capoluogo": False, "x": 3000, "y": 4000},
            {"pro_com": "3", "name": "Bolzano/Bozen", "uts": 3, "capoluogo": True, "x": 0, "y": 0},
        ]
        comuni = s.Comuni(rows)
        self.assertEqual(comuni.one("Paternò"), 0)
        self.assertEqual(comuni.one("Bolzano"), 2)
        self.assertEqual(comuni.km(0, 1), 5.0)
        with self.assertRaises(s.StudentatiError):
            comuni.one("Atlantide")


if __name__ == "__main__":
    unittest.main()
