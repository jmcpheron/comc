"""Validate curated chronology and emit source-backed web timeline data."""

from __future__ import annotations

import argparse
import html
import json
import re
from datetime import date
from pathlib import Path
from typing import Any

import yaml

PIPELINE_DIR = Path(__file__).resolve().parents[1]
PROJECT_DIR = PIPELINE_DIR.parent
CURATED_PATH = PIPELINE_DIR / "curated" / "timeline.yaml"
CHAPTER_DIR = PROJECT_DIR / "web" / "public" / "data" / "book" / "chapters"
ENTITY_PATH = PROJECT_DIR / "web" / "public" / "data" / "graph" / "entities.json"
OUTPUT_PATH = PROJECT_DIR / "web" / "public" / "data" / "timeline" / "events.json"

PRECISIONS = {"exact", "approximate", "circa", "relative"}
PHASES = {"fall", "prison", "rebirth", "rome", "paris", "reckoning"}
TAG_RE = re.compile(r"<[^>]+>")
SPACE_RE = re.compile(r"\s+")


def clean_excerpt(value: str, limit: int = 300) -> str:
    text = html.unescape(TAG_RE.sub("", value))
    text = SPACE_RE.sub(" ", text).strip()
    if len(text) <= limit:
        return text
    shortened = text[: limit + 1].rsplit(" ", 1)[0].rstrip(" ,;:—-")
    return f"{shortened}…"


def read_json(path: Path) -> Any:
    return json.loads(path.read_text(encoding="utf-8"))


def build() -> dict[str, Any]:
    curated = yaml.safe_load(CURATED_PATH.read_text(encoding="utf-8"))
    events = curated.get("events", [])
    if not isinstance(events, list) or not events:
        raise ValueError("timeline.yaml must contain a non-empty events list")

    entity_names = {entity["id"]: entity["name"] for entity in read_json(ENTITY_PATH)}
    seen_ids: set[str] = set()
    previous_date: date | None = None
    output_events: list[dict[str, Any]] = []

    for index, raw in enumerate(events, start=1):
        event = dict(raw)
        event_id = event.get("id")
        if not isinstance(event_id, str) or not event_id:
            raise ValueError(f"event {index} has no id")
        if event_id in seen_ids:
            raise ValueError(f"duplicate event id: {event_id}")
        seen_ids.add(event_id)

        try:
            sort_date = date.fromisoformat(str(event["sort_date"]))
        except (KeyError, ValueError) as exc:
            raise ValueError(f"{event_id}: invalid sort_date") from exc
        if previous_date and sort_date < previous_date:
            raise ValueError(f"{event_id}: events are not in chronological order")
        previous_date = sort_date

        if event.get("precision") not in PRECISIONS:
            raise ValueError(f"{event_id}: unknown precision {event.get('precision')!r}")
        if event.get("phase") not in PHASES:
            raise ValueError(f"{event_id}: unknown phase {event.get('phase')!r}")

        chapter_number = event.get("chapter")
        paragraph_number = event.get("paragraph")
        chapter_path = CHAPTER_DIR / f"ch{chapter_number:03d}.json"
        if not chapter_path.exists():
            raise ValueError(f"{event_id}: chapter {chapter_number} does not exist")
        chapter = read_json(chapter_path)
        paragraphs = chapter["paragraphs"]
        if not isinstance(paragraph_number, int) or not 0 <= paragraph_number < len(paragraphs):
            raise ValueError(f"{event_id}: paragraph {paragraph_number} is outside chapter {chapter_number}")

        # Participants are graph entity ids; a mapping form {id, as} labels the
        # persona worn in this scene (the Count, Abbé Busoni) while validating
        # and linking as the underlying entity.
        participants: list[dict[str, str]] = []
        for ref in event.pop("entity_ids", []):
            if isinstance(ref, dict):
                entity_id, display = ref.get("id"), ref.get("as")
                if not entity_id or not display:
                    raise ValueError(f"{event_id}: participant mappings need id and as")
            else:
                entity_id, display = ref, None
            if entity_id not in entity_names:
                raise ValueError(f"{event_id}: unknown graph entity: {entity_id}")
            participants.append(
                {"id": entity_id, "name": display or entity_names[entity_id]}
            )

        event["sort_date"] = sort_date.isoformat()
        event["chapter_title"] = chapter["title"]
        event["source_excerpt"] = clean_excerpt(paragraphs[paragraph_number])
        event["participants"] = participants
        output_events.append(event)

    return {
        "generated_from": "pipeline/curated/timeline.yaml and the Project Gutenberg text",
        "chronology_note": curated["chronology_note"].strip(),
        "events": output_events,
    }


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--check",
        action="store_true",
        help="validate that committed output matches regenerated data without writing",
    )
    args = parser.parse_args()
    payload = build()
    rendered = json.dumps(payload, ensure_ascii=False, indent=2) + "\n"

    if args.check:
        if not OUTPUT_PATH.exists() or OUTPUT_PATH.read_text(encoding="utf-8") != rendered:
            raise SystemExit(f"timeline output is stale; run: python -m comc_pipeline.build_timeline")
        print(f"Timeline is current: {len(payload['events'])} events")
        return

    OUTPUT_PATH.parent.mkdir(parents=True, exist_ok=True)
    OUTPUT_PATH.write_text(rendered, encoding="utf-8")
    print(f"Wrote {len(payload['events'])} events to {OUTPUT_PATH.relative_to(PROJECT_DIR)}")


if __name__ == "__main__":
    main()
