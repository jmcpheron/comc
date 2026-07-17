"""Vision pass: clickable people and objects in each public-domain engraving.

The browser never calls the model. This script runs during curation and emits
normalized, responsive silhouette outlines to:

    web/public/data/image-hotspots.json

Incremental by default. Use ``--chapter`` or ``--limit`` for a small review
batch before mapping the full collection.
"""

from __future__ import annotations

import argparse
import asyncio
import base64
import json
import os
import re
import subprocess
import threading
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

MODEL = "gpt-5.3-chat-latest"
REASONING_EFFORT = "medium"
SEGMENTATION_MODEL = "facebook/sam2.1-hiera-tiny"
CONCURRENCY = 4

PROMPT = """\
Curate the visible, meaningful people and plot-bearing objects in this
public-domain engraving from Alexandre Dumas's "The Count of Monte Cristo".

It appears in Chapter {chapter}, "{title}", after paragraph {paragraph}.
Supplementary AI caption (use only as a hint; it may misidentify people):
{caption}

Nearby text:
---
{context}
---

Graph entities known to occur in this chapter are listed as:
ENTITY_ID | TYPE | DISPLAY NAME
{entities}

Evidence priority for identity:
1. The quoted novel passage and any caption printed inside the engraving.
2. Character attributes explicitly described in that passage (age, dress,
   position, action, companions).
3. The supplementary AI caption only when it agrees with the first two.

Return one JSON object with a "hotspots" array. Identify 1–4 visually distinct,
story-relevant targets. Prefer named people who participate in the depicted
action. Omit generic scenery, background crowds, furniture, clothing details,
and weapons unless the passage makes that individual object important to the
plot. Never annotate a person's weapon, clothing, or accessory separately when
the person is already annotated.

Each hotspot must contain:

- "label": short reader-facing name
- "kind": "person", "object", "location", or "detail"
- "entityId": an exact ENTITY_ID above when the identity is well supported,
  otherwise null. The label or description must explicitly support that entity;
  never choose a merely related candidate. Prefer a specific named entity over
  a generic duplicate.
- "description": one short sentence combining the visual evidence and story role
- "box": [left, top, right, bottom] around the complete visible target.
  Coordinates are integers from 0 to 1000 measured from the engraving's
  top-left corner. Include the whole person from hat to shoes and all visible
  limbs. A dedicated segmentation pass will derive the precise silhouette.
- "anchor": one [x, y] point, also from 0 to 1000, on a visually distinctive
  part safely inside the target. Keep different anchors separated when possible.

Only map something actually visible. Do not infer a hidden character. Before
answering, cross-check every identity against the passage and visible plate.
For every person, verify that the box extends from the top of the visible head
or hat to the lowest visible hem or shoes and includes the visible arms; a box
around only a head or torso is invalid.
If an identity is uncertain, use a descriptive label and a null entityId.
Reply with JSON only."""


def strip_tags(html: str) -> str:
    return re.sub(r"<[^>]+>", "", html.replace("<br>", " "))


def env_files() -> list[Path]:
    """Find secrets in this checkout or the primary checkout of a git worktree."""
    candidates = [REPO / "pipeline" / "graphrag" / ".env", REPO / "pipeline" / ".env"]
    try:
        common_dir = Path(
            subprocess.run(
                ["git", "rev-parse", "--git-common-dir"],
                cwd=REPO,
                check=True,
                capture_output=True,
                text=True,
            ).stdout.strip()
        ).resolve()
        primary_checkout = common_dir.parent
        candidates.extend(
            [
                primary_checkout / "pipeline" / "graphrag" / ".env",
                primary_checkout / "pipeline" / ".env",
            ]
        )
    except (OSError, subprocess.SubprocessError):
        pass
    return list(dict.fromkeys(candidates))


def api_key() -> str:
    key = os.environ.get("OPENAI_API_KEY") or os.environ.get("GRAPHRAG_API_KEY")
    if key:
        return key
    for envfile in env_files():
        if envfile.exists():
            values = dotenv_values(envfile)
            key = values.get("OPENAI_API_KEY") or values.get("GRAPHRAG_API_KEY")
            if key:
                return key
    raise SystemExit("no OPENAI_API_KEY/GRAPHRAG_API_KEY found in pipeline .env files")


def figure_records(
    chapter_filter: int | None,
    figure_filters: set[str] | None = None,
) -> list[dict[str, Any]]:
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
            if figure_filters and figure["id"] not in figure_filters:
                continue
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


def normalized_point(raw: Any) -> list[float] | None:
    if not isinstance(raw, (list, tuple)) or len(raw) != 2:
        return None
    try:
        x, y = float(raw[0]), float(raw[1])
    except (TypeError, ValueError):
        return None
    if not (0 <= x <= 1000 and 0 <= y <= 1000):
        return None
    return [round(x / 1000, 4), round(y / 1000, 4)]


def polygon_area(points: list[list[float]]) -> float:
    return abs(
        sum(
            x1 * y2 - x2 * y1
            for (x1, y1), (x2, y2) in zip(points, points[1:] + points[:1])
        )
    ) / 2


def normalized_box(raw: Any) -> list[float] | None:
    if not isinstance(raw, (list, tuple)) or len(raw) != 4:
        return None
    try:
        left, top, right, bottom = (float(value) / 1000 for value in raw)
    except (TypeError, ValueError):
        return None
    if not all(0 <= value <= 1 for value in (left, top, right, bottom)):
        return None
    if right - left < 0.02 or bottom - top < 0.02:
        return None
    return [round(left, 4), round(top, 4), round(right, 4), round(bottom, 4)]


def normalized_hotspots(payload: Any, entity_names: dict[str, list[str]]) -> list[dict[str, Any]]:
    if not isinstance(payload, dict) or not isinstance(payload.get("hotspots"), list):
        return []
    hotspots: list[dict[str, Any]] = []
    for raw in payload["hotspots"][:4]:
        if not isinstance(raw, dict):
            continue
        box = normalized_box(raw.get("box"))
        if box is None:
            continue
        label = str(raw.get("label", "")).strip()
        description = str(raw.get("description", "")).strip()
        if not label or not description:
            continue
        entity_id = supported_entity_id(raw.get("entityId"), label, description, entity_names)
        kind = str(raw.get("kind", "detail")).lower()
        if kind not in {"person", "object", "location", "detail"}:
            kind = "detail"
        if kind == "person" and box[3] - box[1] < 0.24:
            continue
        anchor = normalized_point(raw.get("anchor"))
        if anchor is None:
            anchor = [round((box[0] + box[2]) / 2, 4), round((box[1] + box[3]) / 2, 4)]
        hotspots.append(
            {
                "id": f"h{len(hotspots) + 1}",
                "label": label,
                "kind": kind,
                "entityId": entity_id,
                "description": description,
                "box": box,
                "anchor": anchor,
            },
        )
    return hotspots


class Segmenter:
    """Turn coarse vision-model boxes into simplified SAM 2 silhouette polygons."""

    def __init__(self, model_name: str = SEGMENTATION_MODEL) -> None:
        self.model_name = model_name
        self._lock = threading.Lock()
        self._model: Any = None
        self._processor: Any = None

    def _load(self) -> None:
        if self._model is not None:
            return
        try:
            from transformers import Sam2Model, Sam2Processor
        except ImportError as exc:
            raise RuntimeError(
                'segmentation dependencies are missing; run via "make map-images" '
                'or install the pipeline vision extra'
            ) from exc
        print(f"loading segmentation model {self.model_name}")
        self._processor = Sam2Processor.from_pretrained(self.model_name)
        self._model = Sam2Model.from_pretrained(self.model_name).eval()

    @staticmethod
    def _outline(mask: Any) -> list[list[float]] | None:
        from skimage.measure import approximate_polygon, find_contours

        height, width = mask.shape
        contours = find_contours(mask, 0.5)
        if not contours:
            return None
        contour = max(
            contours,
            key=lambda values: polygon_area([[float(col), float(row)] for row, col in values]),
        )
        tolerance = max(height, width) * 0.0025
        simplified = approximate_polygon(contour, tolerance=tolerance)
        while len(simplified) > 48 and tolerance < max(height, width) * 0.04:
            tolerance *= 1.35
            simplified = approximate_polygon(contour, tolerance=tolerance)
        points = [
            [round(float(col) / width, 4), round(float(row) / height, 4)]
            for row, col in simplified
        ]
        if len(points) > 1 and points[0] == points[-1]:
            points.pop()
        if len(points) < 6 or polygon_area(points) < 0.001:
            return None
        return points

    @staticmethod
    def _mask_score(mask: Any, target: dict[str, Any], predicted_iou: float) -> float:
        import numpy as np

        rows, columns = np.nonzero(mask)
        if not len(rows):
            return -1.0
        height, width = mask.shape
        mask_width = (columns.max() - columns.min() + 1) / width
        mask_height = (rows.max() - rows.min() + 1) / height
        box_width = target["box"][2] - target["box"][0]
        box_height = target["box"][3] - target["box"][1]
        width_coverage = min(mask_width / box_width, 1.0)
        height_coverage = min(mask_height / box_height, 1.0)
        if target["kind"] == "person":
            # SAM offers small/medium/large candidates. Named figures should
            # cover the model's verified hat-to-shoes box, not just a face or torso.
            return predicted_iou + 1.5 * height_coverage + 0.35 * width_coverage
        return predicted_iou + 0.4 * height_coverage + 0.4 * width_coverage

    def apply(self, image_path: Path, targets: list[dict[str, Any]]) -> list[dict[str, Any]]:
        if not targets:
            return []
        with self._lock:
            self._load()
            from PIL import Image
            import torch

            image = Image.open(image_path).convert("RGB")
            width, height = image.size
            boxes = [
                [
                    target["box"][0] * width,
                    target["box"][1] * height,
                    target["box"][2] * width,
                    target["box"][3] * height,
                ]
                for target in targets
            ]
            points = [
                [[target["anchor"][0] * width, target["anchor"][1] * height]]
                for target in targets
            ]
            labels = [[1] for _ in targets]
            inputs = self._processor(
                images=image,
                input_boxes=[boxes],
                input_points=[points],
                input_labels=[labels],
                return_tensors="pt",
            )
            with torch.no_grad():
                outputs = self._model(**inputs)
            masks = self._processor.post_process_masks(
                outputs.pred_masks,
                inputs["original_sizes"],
            )[0]

            hotspots: list[dict[str, Any]] = []
            for target, candidates, scores in zip(targets, masks, outputs.iou_scores[0]):
                best = max(
                    range(len(candidates)),
                    key=lambda index: self._mask_score(
                        candidates[index].detach().cpu().numpy(),
                        target,
                        float(scores[index].item()),
                    ),
                )
                outline = self._outline(candidates[best].detach().cpu().numpy())
                if outline is None:
                    continue
                hotspot = {key: value for key, value in target.items() if key != "box"}
                hotspot["id"] = f"h{len(hotspots) + 1}"
                hotspot["outline"] = outline
                hotspots.append(hotspot)
            return hotspots


async def map_figure(
    client: AsyncOpenAI,
    semaphore: asyncio.Semaphore,
    record: dict[str, Any],
    model: str,
    segmenter: Segmenter,
) -> tuple[str, list[dict[str, Any]] | None]:
    image_path = IMAGES / f'{record["id"]}.webp'
    if not image_path.exists():
        return record["id"], None
    image = base64.b64encode(image_path.read_bytes()).decode()
    prompt = PROMPT.format(**record)
    async with semaphore:
        try:
            response = await client.chat.completions.create(
                model=model,
                reasoning_effort=REASONING_EFFORT,
                response_format={"type": "json_object"},
                messages=[
                    {
                        "role": "user",
                        "content": [
                            {"type": "text", "text": prompt},
                            {
                                "type": "image_url",
                                "image_url": {"url": f"data:image/webp;base64,{image}", "detail": "high"},
                            },
                        ],
                    },
                ],
            )
            payload = json.loads(response.choices[0].message.content or "{}")
            targets = normalized_hotspots(payload, record["entity_names"])
            hotspots = await asyncio.to_thread(segmenter.apply, image_path, targets)
            return record["id"], hotspots
        except Exception as exc:  # noqa: BLE001 - preserve the rest of an incremental batch
            print(f'  ! {record["id"]}: {exc}')
            return record["id"], None


async def run(args: argparse.Namespace) -> None:
    existing: dict[str, list[dict[str, Any]]] = {}
    if OUT.exists():
        existing = json.loads(OUT.read_text(encoding="utf-8"))
    records = figure_records(args.chapter, set(args.figure) or None)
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
    segmenter = Segmenter(args.segment_model)
    tasks = [map_figure(client, semaphore, record, args.model, segmenter) for record in todo]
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
    parser.add_argument("--figure", action="append", default=[], help="map one figure id (repeatable)")
    parser.add_argument("--limit", type=int, help="map at most this many missing figures")
    parser.add_argument("--force", action="store_true", help="replace existing mappings in scope")
    parser.add_argument("--model", default=MODEL, help=f"vision model (default: {MODEL})")
    parser.add_argument(
        "--segment-model",
        default=SEGMENTATION_MODEL,
        help=f"segmentation model (default: {SEGMENTATION_MODEL})",
    )
    return parser.parse_args()


if __name__ == "__main__":
    asyncio.run(run(parse_args()))
