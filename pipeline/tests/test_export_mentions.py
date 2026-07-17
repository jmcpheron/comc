from __future__ import annotations

import unittest

from comc_pipeline.export_mentions import build_patterns, scan_paragraph


class MentionScanningTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.patterns = build_patterns()

    def test_matches_accented_unaccented_case_and_decomposed_forms(self) -> None:
        html = "Mercedes, Mercédès, and Merce\u0301de\u0300s"
        hits = [
            hit for hit in scan_paragraph(html, self.patterns)
            if hit["entityId"] == "mercedes"
        ]
        self.assertEqual(
            [hit["surface"] for hit in hits],
            ["Mercedes", "Mercédès", "Merce\u0301de\u0300s"],
        )
        for hit in hits:
            self.assertEqual(html[hit["start"]:hit["end"]], hit["surface"])

    def test_ignores_tag_attributes_and_preserves_visible_offsets(self) -> None:
        html = '<i title="Mercedes">Mercédès</i>'
        hits = [
            hit for hit in scan_paragraph(html, self.patterns)
            if hit["entityId"] == "mercedes"
        ]
        self.assertEqual(len(hits), 1)
        self.assertEqual(hits[0]["surface"], "Mercédès")
        self.assertEqual(html[hits[0]["start"]:hits[0]["end"]], "Mercédès")

    def test_respects_word_boundaries(self) -> None:
        self.assertFalse(
            any(
                hit["entityId"] == "mercedes"
                for hit in scan_paragraph("Mercedesville", self.patterns)
            )
        )

    def test_does_not_turn_generic_lowercase_words_into_names(self) -> None:
        self.assertFalse(scan_paragraph("the count waited", self.patterns))

    def test_longest_alias_claims_overlapping_match(self) -> None:
        hits = scan_paragraph("Madame de Morcerf", self.patterns)
        self.assertEqual(
            [(hit["entityId"], hit["surface"]) for hit in hits],
            [("mercedes", "Madame de Morcerf")],
        )


if __name__ == "__main__":
    unittest.main()
