"""Fetch the 449 engravings of the illustrated Gutenberg edition (#1184) and
emit web-optimized WebP versions.

  originals -> pipeline/images_raw/          (gitignored cache, full quality)
  web copy  -> web/public/images/<id>.webp   (max 800px wide, committed)

Polite to gutenberg.org: sequential, 0.4s delay, skips files already cached.
"""

from __future__ import annotations

import re
import time
from pathlib import Path
from urllib.request import Request, urlopen

from PIL import Image

REPO = Path(__file__).resolve().parents[2]
SOURCE = REPO / "text" / "comc.html"
RAW = REPO / "pipeline" / "images_raw"
WEB = REPO / "web" / "public" / "images"

BASE_URL = "https://www.gutenberg.org/cache/epub/1184/images/"
UA = "comc-explorer/0.1 (personal project; contact: jason.mcpheron@gmail.com)"
MAX_WIDTH = 800
WEBP_QUALITY = 78


def image_ids() -> list[str]:
    srcs = re.findall(r'<img[^>]*src="images/([^"]+)"', SOURCE.read_text(encoding="utf-8"))
    seen: list[str] = []
    for s in srcs:
        if s not in seen:
            seen.append(s)
    return seen


def main() -> None:
    RAW.mkdir(exist_ok=True)
    WEB.mkdir(parents=True, exist_ok=True)
    ids = image_ids()
    print(f"{len(ids)} engravings referenced")

    fetched = 0
    for name in ids:
        raw_path = RAW / name
        if not raw_path.exists():
            req = Request(BASE_URL + name, headers={"User-Agent": UA})
            raw_path.write_bytes(urlopen(req, timeout=60).read())
            fetched += 1
            if fetched % 25 == 0:
                print(f"  downloaded {fetched}...")
            time.sleep(0.4)

        webp_path = WEB / (Path(name).stem + ".webp")
        if not webp_path.exists():
            img = Image.open(raw_path).convert("RGB")
            if img.width > MAX_WIDTH:
                img = img.resize(
                    (MAX_WIDTH, round(img.height * MAX_WIDTH / img.width)),
                    Image.LANCZOS,
                )
            img.save(webp_path, "WEBP", quality=WEBP_QUALITY)

    total_kb = sum(p.stat().st_size for p in WEB.glob("*.webp")) // 1024
    print(f"done: {fetched} newly downloaded, {len(list(WEB.glob('*.webp')))} webp files, "
          f"{total_kb / 1024:.1f} MB web payload")


if __name__ == "__main__":
    main()
