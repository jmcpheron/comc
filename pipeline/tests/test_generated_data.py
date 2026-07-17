from __future__ import annotations

import json
import math
import unittest
from pathlib import Path


REPO = Path(__file__).resolve().parents[2]
GRAPH = REPO / "web" / "public" / "data" / "graph"
MENTIONS = REPO / "web" / "public" / "data" / "mentions"


class GeneratedDataTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.entities = json.loads((GRAPH / "entities.json").read_text(encoding="utf-8"))
        cls.relationships = json.loads(
            (GRAPH / "relationships.json").read_text(encoding="utf-8")
        )
        cls.entity_ids = {entity["id"] for entity in cls.entities}

    def test_entity_ids_are_unique_and_coordinates_are_finite(self) -> None:
        self.assertEqual(len(self.entity_ids), len(self.entities))
        for entity in self.entities:
            self.assertTrue(math.isfinite(entity["x"]), entity["id"])
            self.assertTrue(math.isfinite(entity["y"]), entity["id"])

    def test_relationship_endpoints_exist(self) -> None:
        for relationship in self.relationships:
            self.assertIn(relationship["source"], self.entity_ids)
            self.assertIn(relationship["target"], self.entity_ids)

    def test_reader_mention_targets_exist(self) -> None:
        for path in MENTIONS.glob("ch*.json"):
            payload = json.loads(path.read_text(encoding="utf-8"))
            for mention in payload["mentions"]:
                self.assertIn(mention["entityId"], self.entity_ids, path.name)

    def test_mercedes_has_one_canonical_person_node(self) -> None:
        matches = [
            entity
            for entity in self.entities
            if entity["type"] == "person"
            and entity["name"].casefold() in {"mercedes", "mercédès"}
        ]
        self.assertEqual(
            [(entity["id"], entity["name"]) for entity in matches],
            [("mercedes", "Mercédès")],
        )


if __name__ == "__main__":
    unittest.main()
