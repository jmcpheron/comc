"""Repair entity ids in web/public/data/image-hotspots.json after merges.

Hotspots are curated incrementally with vision calls and committed, so they are
NOT regenerated when the alias merge changes graph slugs. This script rewrites
any hotspot entityId that no longer resolves in graph/entities.json:

  1. alias-derived: slugify every surface form in curated/aliases.yaml and map
     that slug to the entry id ("lord-wilmore" -> edmond-dantes), guarded so a
     person entry never claims a location hotspot;
  2. numeric-suffix fallback: "mercedes-150" -> "mercedes" before rule 1;
  3. the blended "morrel": father or son by the figure's chapter (Pierre leaves
     the story at ch. 30);
  4. ids with no plausible target become entityId: null (label-only hotspot).

Run after `make export`. Fails loudly on anything it cannot classify.
"""

from __future__ import annotations

import json
import re
from pathlib import Path

import yaml

from .export_web import slugify

REPO = Path(__file__).resolve().parents[2]
ALIASES = REPO / "pipeline" / "curated" / "aliases.yaml"
GRAPH_ENTITIES = REPO / "web" / "public" / "data" / "graph" / "entities.json"
HOTSPOTS = REPO / "web" / "public" / "data" / "image-hotspots.json"
CHAPTERS = REPO / "web" / "public" / "data" / "book" / "chapters"

# Extraction noise with no graph target worth pointing at.
UNLINKABLE = {"pickaxe"}

# The blended "Morrel" folds into Maximilian, but engravings up to the rescue
# of Morrel & Son (ch. 30) depict his father.
MORREL_LAST_FATHER_CHAPTER = 31

NUM_SUFFIX = re.compile(r"-\d+$")


def alias_slug_map() -> dict[str, tuple[str, str]]:
    """slug of any curated surface form -> (entry id, entry type)."""
    entries = yaml.safe_load(ALIASES.read_text(encoding="utf-8")) or []
    mapping: dict[str, tuple[str, str]] = {}
    for entry in entries:
        for surface in [entry["canonical"], *entry.get("aliases", [])]:
            mapping.setdefault(slugify(surface), (entry["id"], entry.get("type", "")))
    return mapping


def figure_chapters() -> dict[str, int]:
    fig_chapter: dict[str, int] = {}
    for path in CHAPTERS.glob("ch*.json"):
        chapter = json.loads(path.read_text(encoding="utf-8"))
        for figure in chapter.get("figures", []):
            fig_chapter[figure["id"]] = chapter["n"]
    return fig_chapter


def main() -> None:
    hotspots = json.loads(HOTSPOTS.read_text(encoding="utf-8"))
    graph_ids = {
        entity["id"]
        for entity in json.loads(GRAPH_ENTITIES.read_text(encoding="utf-8"))
    }
    aliases = alias_slug_map()
    fig_chapter = figure_chapters()

    remapped: dict[tuple[str, str], int] = {}
    unlinked: dict[str, int] = {}
    unresolved: set[str] = set()

    for fig_id, spots in hotspots.items():
        for spot in spots:
            stale = spot.get("entityId")
            if not stale or stale in graph_ids:
                continue

            if stale == "morrel":
                chapter = fig_chapter.get(fig_id, 0)
                target = (
                    "pierre-morrel"
                    if chapter and chapter <= MORREL_LAST_FATHER_CHAPTER
                    else "maximilian-morrel"
                )
            elif stale in UNLINKABLE:
                spot["entityId"] = None
                unlinked[stale] = unlinked.get(stale, 0) + 1
                continue
            else:
                candidate = aliases.get(stale) or aliases.get(NUM_SUFFIX.sub("", stale))
                if candidate is None:
                    unresolved.add(stale)
                    continue
                target, entry_type = candidate
                kind = spot.get("kind")
                if kind in {"person", "location", "organization"} and entry_type and kind != entry_type:
                    unresolved.add(stale)
                    continue

            if target not in graph_ids:
                unresolved.add(stale)
                continue
            spot["entityId"] = target
            remapped[(stale, target)] = remapped.get((stale, target), 0) + 1

    if unresolved:
        raise SystemExit(
            "hotspot ids with no mapping (add an alias entry or list in UNLINKABLE): "
            + ", ".join(sorted(unresolved))
        )

    HOTSPOTS.write_text(
        json.dumps(hotspots, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )
    for (stale, target), count in sorted(remapped.items()):
        print(f"  {stale} -> {target}  ({count})")
    for stale, count in sorted(unlinked.items()):
        print(f"  {stale} -> (label only)  ({count})")
    print(f"remapped {sum(remapped.values())} hotspot links, unlinked {sum(unlinked.values())}")


if __name__ == "__main__":
    main()
