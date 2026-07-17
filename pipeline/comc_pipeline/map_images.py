"""Vision pass: clickable people and objects in each public-domain engraving.

The browser never calls the model. This script runs during curation and emits
normalized, responsive hotspot rectangles to:

    web/public/data/image-hotspots.json

Incremental by default. Use ``--chapter`` or ``--limit`` for a small review
batch before mapping the full collection.
"""

from __future__ import annotations

import argparse
import asyncio
import base64
import json
import re
import unicodedata
from pathlib import Path
from typing import Any

from dotenv import dotenv_values
from openai import AsyncOpenAI

REPO = Path(__file__).resolve().parents[2]
CHAPTERS = REPO / "web" / "public" / "data" / "book" / "chapters"
MENTIONS = REPO / "web" / "public" / "data" / "mentions"
ENTITIES = REPO / "web" / "public" / "data" / "graph" / "entities.json"
CAPTIONS = REPO / "web" / "public" / "data" / "images.json"
IMAGES = REPO / "web" / "public" / "images"
OUT = REPO / "web" / "public" / "data" / "image-hotspots.json"

MODEL = "gpt-5.4-mini"
CONCURRENCY = 4

PROMPT = """\
Map the visible, meaningful people and objects in this public-domain engraving
from Alexandre Dumas's "The Count of Monte Cristo".

It appears in Chapter {chapter}, "{title}", after paragraph {paragraph}.
Existing plate caption: {caption}

Nearby text:
---
{context}
---

Graph entities known to occur in this chapter are listed as:
ENTITY_ID | TYPE | DISPLAY NAME
{entities}

Return one JSON object with a "hotspots" array. Identify 2–6 visually distinct,
story-relevant people or objects. Each hotspot must contain:

- "label": short reader-facing name
- "kind": "person", "object", "location", or "detail"
- "entityId": an exact ENTITY_ID above when the identity is well supported,
  otherwise null. The label or description must explicitly support that entity;
  never choose a merely related candidate. Prefer a specific named entity over
  a generic duplicate.
- "description": one short sentence explaining what the reader is looking at
- "x", "y", "width", "height": a tight rectangle as fractions from 0 to 1,
  measured from the engraving's top-left corner

Only map something actually visible. Do not infer a hidden character. Make boxes
large enough to tap but avoid overlap where possible. Reply with JSON only."""


def strip_tags(html: str) -> str:
    return re.sub(r"<[^>]+>", "", html.replace("<br>", " "))


def api_key() -> str:
    for envfile in (REPO / "pipeline" / "graphrag" / ".env", REPO / "pipeline" / ".env"):
        if envfile.exists():
            values = dotenv_values(envfile)
            key = values.get("OPENAI_API_KEY") or values.get("GRAPHRAG_API_KEY")
            if key:
                return key
    raise SystemExit("no OPENAI_API_KEY/GRAPHRAG_API_KEY found in pipeline .env files")


def figure_records(chapter_filter: int | None) -> list[dict[str, Any]]:
    captions: dict[str, str] = json.loads(CAPTIONS.read_text(encoding="utf-8"))
    entities: list[dict[str, Any]] = json.loads(ENTITIES.read_text(encoding="utf-8"))
    records: list[dict[str, Any]] = []

    for path in sorted(CHAPTERS.glob("ch*.json")):
        chapter = json.loads(path.read_text(encoding="utf-8"))
        if chapter_filter is not None and chapter["n"] != chapter_filter:
            continue
        chapter_entities = [entity for entity in entities if chapter["n"] in entity["chapters"]]
        chapter_entities.sort(key=lambda entity: (-entity["degree"], entity["name"]))

        mention_path = MENTIONS / f'ch{chapter["n"]:03d}.json'
        mentions = json.loads(mention_path.read_text(encoding="utf-8"))["mentions"] if mention_path.exists() else []
        paragraphs = chapter["paragraphs"]
        for figure in chapter["figures"]:
            after = figure["afterPara"]
            start = max(0, after - 4)
            end = min(len(paragraphs), max(1, after + 3))
            context = " ".join(strip_tags(paragraph) for paragraph in paragraphs[start:end])
            context = " ".join(context.split()[:420])

            nearby_ids = {
                mention["entityId"]
                for mention in mentions
                if start - 4 <= mention["para"] <= end + 4
            }
            # Nearby text entities lead the list; high-degree chapter entities
            # provide likely ships, objects, and characters omitted by mentions.
            chapter_entities.sort(
                key=lambda entity: (entity["id"] not in nearby_ids, -entity["degree"], entity["name"]),
            )
            candidates = chapter_entities[:80]
            records.append(
                {
                    "id": figure["id"],
                    "chapter": chapter["n"],
                    "title": chapter["title"],
                    "paragraph": max(after, 0),
                    "caption": captions.get(figure["id"], "No caption available."),
                    "context": context,
                    "entities": "\n".join(
                        f'{entity["id"]} | {entity["type"]} | {entity["name"]}' for entity in candidates
                    ),
                    "entity_names": {
                        entity["id"]: [entity["name"], *entity.get("aliases", [])]
                        for entity in candidates
                    },
                },
            )
    return records


def words(value: str) -> set[str]:
    ascii_value = unicodedata.normalize("NFKD", value).encode("ascii", "ignore").decode().lower()
    ignored = {"a", "an", "and", "de", "du", "in", "m", "of", "the"}
    return {word for word in re.findall(r"[a-z0-9]+", ascii_value) if word not in ignored}


def supported_entity_id(
    entity_id: Any,
    label: str,
    description: str,
    entity_names: dict[str, list[str]],
) -> str | None:
    if not isinstance(entity_id, str) or entity_id not in entity_names:
        return None
    visible_words = words(f"{label} {description}")
    name_words = set().union(*(words(name) for name in entity_names[entity_id]))
    return entity_id if visible_words & name_words else None


def normalized_hotspots(payload: Any, entity_names: dict[str, list[str]]) -> list[dict[str, Any]]:
    if not isinstance(payload, dict) or not isinstance(payload.get("hotspots"), list):
        return []
    hotspots: list[dict[str, Any]] = []
    for index, raw in enumerate(payload["hotspots"][:8]):
        if not isinstance(raw, dict):
            continue
        try:
            x = max(0.0, min(1.0, float(raw["x"])))
            y = max(0.0, min(1.0, float(raw["y"])))
            width = max(0.04, min(1.0 - x, float(raw["width"])))
            height = max(0.04, min(1.0 - y, float(raw["height"])))
        except (KeyError, TypeError, ValueError):
            continue
        label = str(raw.get("label", "")).strip()
        description = str(raw.get("description", "")).strip()
        if not label or not description:
            continue
        entity_id = supported_entity_id(raw.get("entityId"), label, description, entity_names)
        kind = str(raw.get("kind", "detail")).lower()
        if kind not in {"person", "object", "location", "detail"}:
            kind = "detail"
        hotspots.append(
            {
                "id": f"h{index + 1}",
                "label": label,
                "kind": kind,
                "entityId": entity_id,
                "description": description,
                "box": {
                    "x": round(x, 4),
                    "y": round(y, 4),
                    "width": round(width, 4),
                    "height": round(height, 4),
                },
            },
        )
    return hotspots


async def map_figure(
    client: AsyncOpenAI,
    semaphore: asyncio.Semaphore,
    record: dict[str, Any],
) -> tuple[str, list[dict[str, Any]] | None]:
    image_path = IMAGES / f'{record["id"]}.webp'
    if not image_path.exists():
        return record["id"], None
    image = base64.b64encode(image_path.read_bytes()).decode()
    prompt = PROMPT.format(**record)
    async with semaphore:
        try:
            response = await client.chat.completions.create(
                model=MODEL,
                response_format={"type": "json_object"},
                messages=[
                    {
                        "role": "user",
                        "content": [
                            {"type": "text", "text": prompt},
                            {
                                "type": "image_url",
                                "image_url": {"url": f"data:image/webp;base64,{image}"},
                            },
                        ],
                    },
                ],
            )
            payload = json.loads(response.choices[0].message.content or "{}")
            return record["id"], normalized_hotspots(payload, record["entity_names"])
        except Exception as exc:  # noqa: BLE001 - preserve the rest of an incremental batch
            print(f'  ! {record["id"]}: {exc}')
            return record["id"], None


async def run(args: argparse.Namespace) -> None:
    existing: dict[str, list[dict[str, Any]]] = {}
    if OUT.exists():
        existing = json.loads(OUT.read_text(encoding="utf-8"))
    records = figure_records(args.chapter)
    records_by_id = {record["id"]: record for record in records}
    scrubbed = 0
    for figure_id, hotspots in existing.items():
        record = records_by_id.get(figure_id)
        if not record:
            continue
        for hotspot in hotspots:
            entity_id = hotspot.get("entityId")
            checked = supported_entity_id(
                entity_id,
                str(hotspot.get("label", "")),
                str(hotspot.get("description", "")),
                record["entity_names"],
            )
            if checked != entity_id:
                hotspot["entityId"] = checked
                scrubbed += 1
    if scrubbed:
        OUT.write_text(json.dumps(existing, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        print(f"removed {scrubbed} unsupported graph links from existing mappings")
    todo = [record for record in records if args.force or record["id"] not in existing]
    if args.limit is not None:
        todo = todo[: args.limit]
    print(f"{len(records)} figures in scope, {len(todo)} to map")
    if not todo:
        return

    client = AsyncOpenAI(api_key=api_key())
    semaphore = asyncio.Semaphore(CONCURRENCY)
    tasks = [map_figure(client, semaphore, record) for record in todo]
    done = 0
    for future in asyncio.as_completed(tasks):
        figure_id, hotspots = await future
        done += 1
        if hotspots:
            existing[figure_id] = hotspots
        print(f"  {done}/{len(todo)} {figure_id}: {len(hotspots or [])} hotspots")
        OUT.write_text(json.dumps(existing, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"wrote {len(existing)} mapped figures -> {OUT.relative_to(REPO)}")


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--chapter", type=int, help="map only one chapter")
    parser.add_argument("--limit", type=int, help="map at most this many missing figures")
    parser.add_argument("--force", action="store_true", help="replace existing mappings in scope")
    return parser.parse_args()


if __name__ == "__main__":
    asyncio.run(run(parse_args()))
