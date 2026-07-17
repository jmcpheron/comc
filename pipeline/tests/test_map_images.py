from __future__ import annotations

import unittest

import numpy as np

from comc_pipeline.map_images import Segmenter, normalized_box, normalized_hotspots


class MapImagesTests(unittest.TestCase):
    def test_normalizes_box_and_anchor(self) -> None:
        payload = {
            "hotspots": [
                {
                    "label": "Old Dantès",
                    "kind": "person",
                    "entityId": "old-dantes",
                    "description": "Old Dantès wears the three-cornered hat described in the passage.",
                    "box": [280, 90, 550, 900],
                    "anchor": [410, 240],
                }
            ]
        }

        result = normalized_hotspots(payload, {"old-dantes": ["Old Dantès"]})

        self.assertEqual(len(result), 1)
        self.assertEqual(result[0]["entityId"], "old-dantes")
        self.assertEqual(result[0]["anchor"], [0.41, 0.24])
        self.assertEqual(result[0]["box"], [0.28, 0.09, 0.55, 0.9])

    def test_rejects_legacy_or_degenerate_box(self) -> None:
        self.assertIsNone(normalized_box([100, 100, 100, 100]))
        result = normalized_hotspots(
            {
                "hotspots": [
                    {
                        "label": "Sword hilt",
                        "kind": "object",
                        "entityId": "sword",
                        "description": "A sword hilt.",
                        "x": 0.2,
                        "y": 0.2,
                        "width": 0.1,
                        "height": 0.1,
                    }
                ]
            },
            {"sword": ["Sword"]},
        )
        self.assertEqual(result, [])

    def test_rejects_torso_only_person_box(self) -> None:
        result = normalized_hotspots(
            {
                "hotspots": [
                    {
                        "label": "Old Dantès",
                        "kind": "person",
                        "entityId": "old-dantes",
                        "description": "Old Dantès in his three-cornered hat.",
                        "box": [390, 50, 580, 230],
                        "anchor": [480, 150],
                    }
                ]
            },
            {"old-dantes": ["Old Dantès"]},
        )
        self.assertEqual(result, [])

    def test_drops_unsupported_entity_link_but_keeps_annotation(self) -> None:
        payload = {
            "hotspots": [
                {
                    "label": "Unknown guest",
                    "kind": "person",
                    "entityId": "old-dantes",
                    "description": "A guest follows the procession.",
                    "box": [80, 90, 240, 600],
                    "anchor": [160, 250],
                }
            ]
        }

        result = normalized_hotspots(payload, {"old-dantes": ["Old Dantès"]})

        self.assertEqual(len(result), 1)
        self.assertIsNone(result[0]["entityId"])

    def test_person_mask_score_prefers_full_body_over_torso(self) -> None:
        target = {"kind": "person", "box": [0.2, 0.1, 0.6, 0.9]}
        torso = np.zeros((100, 100), dtype=bool)
        torso[10:48, 25:55] = True
        full_body = np.zeros((100, 100), dtype=bool)
        full_body[10:88, 25:58] = True

        self.assertGreater(
            Segmenter._mask_score(full_body, target, predicted_iou=0.84),
            Segmenter._mask_score(torso, target, predicted_iou=0.92),
        )


if __name__ == "__main__":
    unittest.main()
