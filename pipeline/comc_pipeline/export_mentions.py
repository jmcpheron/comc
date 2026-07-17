"""Stage 4b: per-chapter mention offsets for reader highlighting.

Scans each chapter's paragraph HTML for the surface forms in
curated/aliases.yaml and emits web/public/data/mentions/chNNN.json:

    { "chapter": 1, "mentions": [
        {"entityId": "edmond-dantes", "para": 4, "start": 12, "end": 18,
         "surface": "Dantès"}, ... ] }

Offsets index into the paragraph HTML string exactly as shipped in
book/chapters/chNNN.json, so the client can slice without re-parsing.
Matching is word-boundary aware, longest-form-first, and never matches
inside a tag (the only tags present are <i>/<b>/<br>).
"""

from __future__ import annotations

import json
import re
import unicodedata
from pathlib import Path

import yaml

from .merge_rules import fold_diacritics

REPO = Path(__file__).resolve().parents[2]
ALIASES = REPO / "pipeline" / "curated" / "aliases.yaml"
CHAPTERS = REPO / "web" / "public" / "data" / "book" / "chapters"
MENTIONS = REPO / "web" / "public" / "data" / "mentions"
GRAPH_ENTITIES = REPO / "web" / "public" / "data" / "graph" / "entities.json"

TAG_RE = re.compile(r"<[^>]+>")


def build_patterns() -> list[tuple[str, re.Pattern[str]]]:
    entries = yaml.safe_load(ALIASES.read_text(encoding="utf-8")) or []
    forms: list[tuple[str, str]] = []
    for e in entries:
        surfaces = set(e.get("aliases", [])) | {e["canonical"]}
        for s in surfaces:
            if e.get("nomention") and s in e["nomention"]:
                continue
            forms.append((e["id"], fold_diacritics(s)))
    # An entry may intentionally list accented and unaccented spellings. Once
    # folded, they are one pattern and should not produce duplicate mentions.
    forms = list(set(forms))
    # longest first so "Edmond Dantès" wins over "Edmond"
    forms.sort(key=lambda item: (-len(item[1]), item[0], item[1]))
    return [
        (eid, re.compile(rf"(?<![\w’']){re.escape(s)}(?![\w’'])"))
        for eid, s in forms
        if s
    ]


def fold_with_spans(value: str) -> tuple[str, list[tuple[int, int]]]:
    """Return accent/case-folded text plus source spans for every output char."""
    folded_chars: list[str] = []
    spans: list[tuple[int, int]] = []
    for index, char in enumerate(value):
        folded = fold_diacritics(char)
        if not folded:
            # Preserve the complete source span for decomposed accents so a
            # generated <mark> does not strand a combining mark outside it.
            if spans and unicodedata.combining(char):
                start, _ = spans[-1]
                spans[-1] = (start, index + 1)
            continue
        for folded_char in folded:
            folded_chars.append(folded_char)
            spans.append((index, index + 1))
    return "".join(folded_chars), spans


def scan_paragraph(
    html: str, patterns: list[tuple[str, re.Pattern[str]]]
) -> list[dict]:
    # mask tags so matches can't start inside them, preserving offsets
    masked = TAG_RE.sub(lambda m: "\x00" * len(m.group(0)), html)
    folded, spans = fold_with_spans(masked)
    taken: list[tuple[int, int]] = []
    found = []
    for eid, pat in patterns:
        for m in pat.finditer(folded):
            folded_start, folded_end = m.span()
            s = spans[folded_start][0]
            e = spans[folded_end - 1][1]
            if any(s < te and e > ts for ts, te in taken):
                continue  # inside an already-claimed (longer) match
            taken.append((s, e))
            found.append({"entityId": eid, "start": s, "end": e, "surface": html[s:e]})
    found.sort(key=lambda f: f["start"])
    return found


def main() -> None:
    patterns = build_patterns()
    total = 0
    payloads: list[tuple[Path, dict]] = []
    mentioned_ids: set[str] = set()
    for f in sorted(CHAPTERS.glob("ch*.json")):
        ch = json.loads(f.read_text(encoding="utf-8"))
        mentions = []
        for i, para in enumerate(ch["paragraphs"]):
            for hit in scan_paragraph(para, patterns):
                mentions.append({"para": i, **hit})
        total += len(mentions)
        mentioned_ids.update(hit["entityId"] for hit in mentions)
        payloads.append((f, {"chapter": ch["n"], "mentions": mentions}))

    if GRAPH_ENTITIES.exists():
        graph_ids = {
            entity["id"]
            for entity in json.loads(GRAPH_ENTITIES.read_text(encoding="utf-8"))
        }
        missing = sorted(mentioned_ids - graph_ids)
        if missing:
            raise RuntimeError(
                "reader mentions target IDs absent from the graph: "
                + ", ".join(missing)
                + ". Run the full `make export` so graph aliases are merged first."
            )

    MENTIONS.mkdir(parents=True, exist_ok=True)
    for source, payload in payloads:
        (MENTIONS / source.name).write_text(
            json.dumps(payload, ensure_ascii=False),
            encoding="utf-8",
        )
    print(f"{total} mentions across {len(list(CHAPTERS.glob('ch*.json')))} chapters "
          f"({len(patterns)} surface forms)")


if __name__ == "__main__":
    main()
