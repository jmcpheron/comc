from __future__ import annotations

import unittest

from comc_pipeline import merge_rules
from comc_pipeline.merge_aliases import build_canonical_map, load_aliases, merged_aliases


class NormalizeTests(unittest.TestCase):
    def test_folds_case_precomposed_and_decomposed_accents(self) -> None:
        expected = "mercedes"
        self.assertEqual(merge_rules.normalize("Mercédès"), expected)
        self.assertEqual(merge_rules.normalize("MERCEDES"), expected)
        self.assertEqual(merge_rules.normalize("Merce\u0301de\u0300s"), expected)

    def test_normalizes_punctuation_and_whitespace(self) -> None:
        self.assertEqual(merge_rules.normalize("  M.\u00a0DE  VILLEFORT  "), "m de villefort")

    def test_does_not_remove_semantic_words(self) -> None:
        self.assertNotEqual(
            merge_rules.normalize("Madame de Villefort"),
            merge_rules.normalize("Villefort"),
        )

    def test_matches_are_exact_after_normalization(self) -> None:
        self.assertTrue(merge_rules.matches("MERCEDES", ["Mercédès"]))
        self.assertFalse(merge_rules.matches("Son of Mercédès", ["Mercédès"]))


class CanonicalMapTests(unittest.TestCase):
    def test_curated_alias_table_has_no_normalized_collisions(self) -> None:
        build_canonical_map([], load_aliases())

    def test_canonical_name_is_an_implicit_alias(self) -> None:
        entry = {
            "id": "mercedes",
            "canonical": "Mercédès",
            "aliases": ["Madame de Morcerf"],
        }
        mapping = build_canonical_map(["Mercedes"], [entry])
        self.assertIs(mapping["Mercedes"], entry)

    def test_normalized_alias_collision_is_rejected(self) -> None:
        entries = [
            {"id": "first", "canonical": "Mercédès", "aliases": []},
            {"id": "second", "canonical": "Mercedes", "aliases": []},
        ]
        with self.assertRaisesRegex(ValueError, "belongs to both"):
            build_canonical_map([], entries)

    def test_merged_aliases_prefer_curated_spelling_and_remove_case_variants(self) -> None:
        entry = {
            "id": "mercedes",
            "canonical": "Mercédès",
            "aliases": ["Mercédès", "Madame de Morcerf"],
        }
        self.assertEqual(
            merged_aliases(entry, ["MERCEDES", "MADAME DE MORCERF", "The Catalan"]),
            ["Madame de Morcerf", "The Catalan"],
        )


if __name__ == "__main__":
    unittest.main()
