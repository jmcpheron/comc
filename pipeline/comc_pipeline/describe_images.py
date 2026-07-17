"""Vision pass: one-sentence caption for each engraving, with story context.

For every figure placed in a chapter, sends the webp plus the surrounding
paragraph text to the indexing model and collects a caption. Output is
web/public/data/images.json:  { "<figure id>": "caption", ... }

Incremental: existing captions are kept; only missing figures are described.
Safe to re-run any time (e.g. after new images download).
"""

from __future__ import annotations

import asyncio
import base64
import json
import re
from pathlib import Path

from dotenv import dotenv_values
from openai import AsyncOpenAI

REPO = Path(__file__).resolve().parents[2]
CHAPTERS = REPO / "web" / "public" / "data" / "book" / "chapters"
IMAGES = REPO / "web" / "public" / "images"
OUT = REPO / "web" / "public" / "data" / "images.json"

MODEL = "gpt-5.4-mini"  # indexing tier
CONCURRENCY = 8

PROMPT = """\
This is an engraving from an illustrated edition of Alexandre Dumas's
"The Count of Monte Cristo". It appears in {where}, near this passage:

---
{context}
---

Write a single elegant caption sentence (under 30 words) describing the scene,
naming the characters shown when the passage makes them identifiable.
Do not start with "This engraving" or "An illustration" — describe the scene
directly, like a museum plate caption. Reply with the caption only."""


def strip_tags(html: str) -> str:
    return re.sub(r"<[^>]+>", "", html.replace("<br>", " "))


def figure_contexts() -> dict[str, dict]:
    """figure id -> {chapter, title, context text (para before + after)}."""
    ctx: dict[str, dict] = {}
    for f in sorted(CHAPTERS.glob("ch*.json")):
        ch = json.loads(f.read_text(encoding="utf-8"))
        paras = ch["paragraphs"]
        for fig in ch["figures"]:
            i = fig["afterPara"]
            around = [strip_tags(p) for p in paras[max(0, i) : i + 2]]
            text = " ".join(around)
            words = text.split()
            if len(words) > 220:
                text = " ".join(words[:220]) + "…"
            ctx[fig["id"]] = {
                "chapter": ch["n"],
                "title": ch["title"],
                "context": text,
            }
    return ctx


def api_key() -> str:
    for envfile in (REPO / "pipeline" / "graphrag" / ".env", REPO / "pipeline" / ".env"):
        if envfile.exists():
            vals = dotenv_values(envfile)
            key = vals.get("OPENAI_API_KEY") or vals.get("GRAPHRAG_API_KEY")
            if key:
                return key
    raise SystemExit("no OPENAI_API_KEY/GRAPHRAG_API_KEY found in pipeline .env files")


async def describe(client: AsyncOpenAI, sem: asyncio.Semaphore, fig_id: str, info: dict) -> tuple[str, str | None]:
    path = IMAGES / f"{fig_id}.webp"
    if not path.exists():
        return fig_id, None
    b64 = base64.b64encode(path.read_bytes()).decode()
    where = f'Chapter {info["chapter"]}, "{info["title"]}"'
    async with sem:
        try:
            resp = await client.chat.completions.create(
                model=MODEL,
                messages=[{
                    "role": "user",
                    "content": [
                        {"type": "text",
                         "text": PROMPT.format(where=where, context=info["context"])},
                        {"type": "image_url",
                         "image_url": {"url": f"data:image/webp;base64,{b64}"}},
                    ],
                }],
            )
            caption = (resp.choices[0].message.content or "").strip().strip('"')
            return fig_id, caption or None
        except Exception as exc:  # noqa: BLE001 — one bad image must not kill the batch
            print(f"  ! {fig_id}: {exc}")
            return fig_id, None


async def run() -> None:
    existing: dict[str, str] = {}
    if OUT.exists():
        existing = json.loads(OUT.read_text(encoding="utf-8"))
    contexts = figure_contexts()
    todo = {fid: info for fid, info in contexts.items() if fid not in existing}
    print(f"{len(contexts)} figures, {len(existing)} already captioned, {len(todo)} to do")
    if not todo:
        return

    client = AsyncOpenAI(api_key=api_key())
    sem = asyncio.Semaphore(CONCURRENCY)
    done = 0
    tasks = [describe(client, sem, fid, info) for fid, info in todo.items()]
    for coro in asyncio.as_completed(tasks):
        fid, caption = await coro
        done += 1
        if caption:
            existing[fid] = caption
        if done % 25 == 0:
            print(f"  {done}/{len(todo)}")
            OUT.write_text(json.dumps(existing, ensure_ascii=False, indent=0),
                           encoding="utf-8")

    OUT.write_text(json.dumps(existing, ensure_ascii=False, indent=0), encoding="utf-8")
    print(f"wrote {len(existing)} captions -> {OUT.relative_to(REPO)}")


if __name__ == "__main__":
    asyncio.run(run())
