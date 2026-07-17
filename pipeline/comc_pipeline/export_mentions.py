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
from pathlib import Path

import yaml

REPO = Path(__file__).resolve().parents[2]
ALIASES = REPO / "pipeline" / "curated" / "aliases.yaml"
CHAPTERS = REPO / "web" / "public" / "data" / "book" / "chapters"
MENTIONS = REPO / "web" / "public" / "data" / "mentions"

TAG_RE = re.compile(r"<[^>]+>")


def build_patterns() -> list[tuple[str, re.Pattern]]:
    entries = yaml.safe_load(ALIASES.read_text(encoding="utf-8")) or []
    forms: list[tuple[str, str]] = []
    for e in entries:
        surfaces = set(e.get("aliases", [])) | {e["canonical"]}
        for s in surfaces:
            if e.get("nomention") and s in e["nomention"]:
                continue
            forms.append((e["id"], s))
    # longest first so "Edmond Dantès" wins over "Edmond"
    forms.sort(key=lambda t: -len(t[1]))
    return [
        (eid, re.compile(rf"(?<![\w’']){re.escape(s)}(?![\w’'])"))
        for eid, s in forms
    ]


def scan_paragraph(html: str, patterns) -> list[dict]:
    # mask tags so matches can't start inside them, preserving offsets
    masked = TAG_RE.sub(lambda m: "\x00" * len(m.group(0)), html)
    taken: list[tuple[int, int]] = []
    found = []
    for eid, pat in patterns:
        for m in pat.finditer(masked):
            s, e = m.span()
            if any(s < te and e > ts for ts, te in taken):
                continue  # inside an already-claimed (longer) match
            taken.append((s, e))
            found.append({"entityId": eid, "start": s, "end": e, "surface": html[s:e]})
    found.sort(key=lambda f: f["start"])
    return found


def main() -> None:
    patterns = build_patterns()
    MENTIONS.mkdir(parents=True, exist_ok=True)
    total = 0
    for f in sorted(CHAPTERS.glob("ch*.json")):
        ch = json.loads(f.read_text(encoding="utf-8"))
        mentions = []
        for i, para in enumerate(ch["paragraphs"]):
            for hit in scan_paragraph(para, patterns):
                mentions.append({"para": i, **hit})
        total += len(mentions)
        (MENTIONS / f.name).write_text(
            json.dumps({"chapter": ch["n"], "mentions": mentions}, ensure_ascii=False),
            encoding="utf-8",
        )
    print(f"{total} mentions across {len(list(CHAPTERS.glob('ch*.json')))} chapters "
          f"({len(patterns)} surface forms)")


if __name__ == "__main__":
    main()
