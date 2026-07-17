from __future__ import annotations

import json
import math
import unittest
from pathlib import Path


REPO = Path(__file__).resolve().parents[2]
DATA = REPO / "web" / "public" / "data"
GRAPH = DATA / "graph"
MENTIONS = DATA / "mentions"
HOTSPOTS = DATA / "image-hotspots.json"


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

    def test_image_hotspot_geometry_is_normalized(self) -> None:
        mappings = json.loads(HOTSPOTS.read_text(encoding="utf-8"))
        for figure_id, hotspots in mappings.items():
            for hotspot in hotspots:
                if hotspot.get("entityId"):
                    self.assertIn(hotspot["entityId"], self.entity_ids, figure_id)
                if "outline" in hotspot:
                    self.assertGreaterEqual(len(hotspot["outline"]), 6, figure_id)
                    for point in [*hotspot["outline"], hotspot["anchor"]]:
                        self.assertEqual(len(point), 2, figure_id)
                        self.assertTrue(all(0 <= coordinate <= 1 for coordinate in point), figure_id)
                else:
                    box = hotspot["box"]
                    self.assertTrue(0 <= box["x"] <= 1, figure_id)
                    self.assertTrue(0 <= box["y"] <= 1, figure_id)
                    self.assertTrue(0 < box["width"] <= 1 - box["x"] + 1e-6, figure_id)
                    self.assertTrue(0 < box["height"] <= 1 - box["y"] + 1e-6, figure_id)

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

    def test_curated_identities_are_fully_folded(self) -> None:
        """Surface-form slugs must not survive as separate graph nodes."""
        for stale in (
            "count", "the-count", "count-of-monte-cristo", "monte-cristo",
            "busoni", "wilmore", "sinbad", "signor-sinbad",
            "faria", "abbe-faria-1350", "abbe-faria-1199", "the-abbe-faria",
            "morrel", "m-morrel", "maximilian", "m-maximilian-morrel",
            "shipbuilder-morrel", "julie-morrel",
            "morrel-son", "messrs-morrel-son", "house-of-morrel-son",
        ):
            self.assertNotIn(stale, self.entity_ids, stale)
        for canonical in ("edmond-dantes", "abbe-faria", "pierre-morrel",
                          "maximilian-morrel", "julie", "morrel-and-son"):
            self.assertIn(canonical, self.entity_ids, canonical)

    def test_timeline_participants_exist(self) -> None:
        events = json.loads(
            (DATA / "timeline" / "events.json").read_text(encoding="utf-8")
        )["events"]
        self.assertTrue(events)
        for event in events:
            for participant in event["participants"]:
                self.assertIn(participant["id"], self.entity_ids, event["id"])

    def test_personas_are_valid(self) -> None:
        personas = json.loads(
            (DATA / "intrigue" / "personas.json").read_text(encoding="utf-8")
        )
        self.assertTrue(personas)
        for record in personas:
            self.assertIn(record["entityId"], self.entity_ids)
            entity = next(e for e in self.entities if e["id"] == record["entityId"])
            alias_pool = {a.casefold() for a in entity["aliases"]} | {
                entity["name"].casefold()
            }
            for persona in record["personas"]:
                self.assertTrue(1 <= persona["first_chapter"] <= 117, record["entityId"])
                self.assertIn(persona["alias"].casefold(), alias_pool, record["entityId"])


if __name__ == "__main__":
    unittest.main()
