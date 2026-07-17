"""Stage 5: intrigue-layer data from curated/aliases.yaml.

Exports the personas blocks (assumed identities with the chapter each mask is
first worn) to web/public/data/intrigue/personas.json:

    [ { "entityId": "edmond-dantes", "canonical": "Edmond Dantès",
        "personas": [ {"alias": "Number 34", "first_chapter": 14}, ... ] } ]

The web app uses first_chapter to keep alias chips and mask reveals behind the
reader's spoiler boundary, so validation here is strict: every persona alias
must also be a merge surface of its entry (otherwise the chip it gates would
never exist), and every entry must resolve in the exported graph.
"""

from __future__ import annotations

import json
from pathlib import Path

import yaml

from .merge_rules import normalize

REPO = Path(__file__).resolve().parents[2]
ALIASES = REPO / "pipeline" / "curated" / "aliases.yaml"
GRAPH_ENTITIES = REPO / "web" / "public" / "data" / "graph" / "entities.json"
OUTPUT = REPO / "web" / "public" / "data" / "intrigue" / "personas.json"


def build() -> list[dict]:
    entries = yaml.safe_load(ALIASES.read_text(encoding="utf-8")) or []
    graph_ids = {
        entity["id"]
        for entity in json.loads(GRAPH_ENTITIES.read_text(encoding="utf-8"))
    }

    payload = []
    for entry in entries:
        personas = entry.get("personas")
        if not personas:
            continue
        if entry["id"] not in graph_ids:
            raise ValueError(f"{entry['id']}: not in the exported graph — run `make export` first")
        surfaces = {normalize(s) for s in [entry["canonical"], *entry.get("aliases", [])]}
        cleaned = []
        for persona in personas:
            alias, first = persona.get("alias"), persona.get("first_chapter")
            if not alias or not isinstance(first, int) or not 1 <= first <= 117:
                raise ValueError(f"{entry['id']}: bad persona {persona!r}")
            if normalize(alias) not in surfaces:
                raise ValueError(
                    f"{entry['id']}: persona {alias!r} is not one of the entry's alias surfaces"
                )
            cleaned.append({"alias": alias, "first_chapter": first})
        cleaned.sort(key=lambda p: (p["first_chapter"], p["alias"]))
        payload.append(
            {"entityId": entry["id"], "canonical": entry["canonical"], "personas": cleaned}
        )
    return payload


def main() -> None:
    payload = build()
    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    OUTPUT.write_text(
        json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )
    masks = sum(len(p["personas"]) for p in payload)
    print(f"Wrote {masks} personas across {len(payload)} identities to {OUTPUT.relative_to(REPO)}")


if __name__ == "__main__":
    main()
