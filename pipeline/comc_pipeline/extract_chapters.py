"""Stage 0: parse the Project Gutenberg HTML into web reader JSON and GraphRAG input text.

Outputs:
  web/public/data/book/toc.json               [{n, id, title, volume, words}]
  web/public/data/book/chapters/chNNN.json    {n, id, title, volume, paragraphs: [html]}
  pipeline/graphrag/input_all/chNNN.txt       plain text, one document per chapter
                                              (Makefile syncs a subset or all into graphrag/input/)
"""

from __future__ import annotations

import json
import re
import sys
from pathlib import Path

from bs4 import BeautifulSoup, NavigableString, Tag

REPO = Path(__file__).resolve().parents[2]
SOURCE = REPO / "text" / "comc.html"
BOOK_DIR = REPO / "web" / "public" / "data" / "book"
INPUT_DIR = REPO / "pipeline" / "graphrag" / "input_all"

# Inline tags preserved in reader HTML; everything else is unwrapped to text.
KEEP_INLINE = {"i", "b", "br"}

HEADING_RE = re.compile(r"Chapter (\d+)\.\s*(.*)", re.S)


def paragraph_html(p: Tag) -> str:
    """Reduce a <p> to text plus the few inline tags the reader renders."""

    def render(node) -> str:
        if isinstance(node, NavigableString):
            return str(node)
        assert isinstance(node, Tag)
        if node.name == "br":
            return "<br>"
        inner = "".join(render(c) for c in node.children)
        if node.name in ("i", "b"):
            return f"<{node.name}>{inner}</{node.name}>"
        # footnote refs (<a><sup>[1]</sup></a>) flatten to their text, e.g. "[1]"
        return inner

    html = "".join(render(c) for c in p.children)
    html = re.sub(r"[ \t]*\n[ \t]*", " ", html).strip()
    html = re.sub(r"  +", " ", html)
    return html


def plain_text(html: str) -> str:
    text = html.replace("<br>", "\n")
    text = re.sub(r"</?\w+>", "", text)
    return text.strip()


def main() -> None:
    soup = BeautifulSoup(SOURCE.read_text(encoding="utf-8"), "lxml")

    chapters = []
    volume = None
    for div in soup.select("div.chapter"):
        h2 = div.find("h2")
        if h2 is not None:
            label = h2.get_text(" ", strip=True)
            if label.startswith("VOLUME"):
                volume = label.title()  # "VOLUME ONE" -> "Volume One"
            continue  # volume marker or FOOTNOTES section — not a chapter
        h3 = div.find("h3")
        if h3 is None:
            continue
        m = HEADING_RE.search(h3.get_text(" ", strip=True))
        if not m:
            continue
        n = int(m.group(1))
        title = re.sub(r"\s+", " ", m.group(2)).strip()

        paragraphs = []
        figures = []  # engravings, positioned after the paragraph at index afterPara
        for child in div.children:
            if not isinstance(child, Tag):
                continue
            if child.name == "p":
                html = paragraph_html(child)
                if html:
                    paragraphs.append(html)
            elif child.name == "div" and "fig" in (child.get("class") or []):
                img = child.find("img")
                if img and img.get("src"):
                    fig_id = Path(img["src"]).stem  # "images/0009m.jpg" -> "0009m"
                    figures.append({"afterPara": len(paragraphs) - 1, "id": fig_id})
        chapters.append({"n": n, "title": title, "volume": volume,
                         "paragraphs": paragraphs, "figures": figures})

    if len(chapters) != 117:
        sys.exit(f"expected 117 chapters, got {len(chapters)}")

    BOOK_DIR.joinpath("chapters").mkdir(parents=True, exist_ok=True)
    INPUT_DIR.mkdir(parents=True, exist_ok=True)

    toc = []
    total_words = 0
    for ch in chapters:
        texts = [plain_text(p) for p in ch["paragraphs"]]
        words = sum(len(t.split()) for t in texts)
        total_words += words
        cid = f"ch{ch['n']:03d}"
        toc.append({"n": ch["n"], "id": cid, "title": ch["title"], "volume": ch["volume"], "words": words})

        BOOK_DIR.joinpath("chapters", f"{cid}.json").write_text(
            json.dumps({"n": ch["n"], "id": cid, "title": ch["title"], "volume": ch["volume"],
                        "paragraphs": ch["paragraphs"], "figures": ch["figures"]},
                       ensure_ascii=False),
            encoding="utf-8",
        )
        INPUT_DIR.joinpath(f"{cid}.txt").write_text(
            f"Chapter {ch['n']}. {ch['title']}\n\n" + "\n\n".join(texts) + "\n",
            encoding="utf-8",
        )

    BOOK_DIR.joinpath("toc.json").write_text(json.dumps(toc, ensure_ascii=False), encoding="utf-8")
    print(f"{len(chapters)} chapters, {total_words} words")
    print(f"ch001 opens: {plain_text(chapters[0]['paragraphs'][0])[:80]!r}")


if __name__ == "__main__":
    main()
