# The Count of Monte Cristo — Explorer

An interface for exploring Alexandre Dumas's *The Count of Monte Cristo*: a
[Microsoft GraphRAG](https://microsoft.github.io/graphrag/)-powered character
relationship graph, a chapter reader, a story timeline (1815–1839), and an
intrigue layer tracking aliases and who-knows-what-when.

Everything sits behind **the reader's veil**: a masthead dial sets the chapter
you have read through (following your bookmark by default), and the graph,
timeline, search, and entity cards reveal only what the story has introduced
by that point — down to Dantès's aliases, which stay hidden until each mask is
first worn ("5 masks yet unworn"). Whole-book portraits blur behind an
explicit reveal until a figure's arc lies fully behind you.

## Layout

- `text/comc.html` — source of truth: the Project Gutenberg HTML of the novel. Never edited.
- `pipeline/` — Python (uv) pipeline. Parses the book, runs GraphRAG indexing
  (OpenAI: `gpt-5.4-mini` extraction, `text-embedding-3-large` embeddings),
  merges entity aliases, and exports web-ready JSON.
- `pipeline/curated/` — hand-edited data: alias table, timeline overrides, secrets.
- `web/` — Vite + React static app (graph / reader / timeline / intrigue views).
- `web/public/data/` — generated JSON, committed so the site builds on CI with no API key.

## Pipeline quickstart

```sh
cd pipeline
cp .env.example .env   # add your OpenAI key
uv sync
make chapters          # Stage 0: HTML → chapter JSON + graphrag input
make images            # Download/optimize the 449 public-domain engravings
make describe          # Build-time vision captions
make map-images        # Build-time clickable regions linked to graph entities
make timeline          # Validate chronology and emit source-backed timeline JSON
make merge             # Triage report for curated/aliases.yaml identity merges
make export            # Graph/mentions JSON + hotspot id repair + personas
```

Image annotations are generated offline with a story-grounded vision pass into
`web/public/data/image-hotspots.json`. A SAM 2 segmentation pass turns each
curated target into a responsive silhouette contour; legacy rectangle data
falls back to point markers until it is regenerated. The mapper can target
individual plates during review:

```sh
make map-images MAP_ARGS="--figure 0023m --figure 0065m --force"
```

The GitHub Pages reader never receives an API key or calls a model at runtime;
normalized contours resize with each engraving and remain keyboard accessible.

## Web quickstart

```sh
cd web
npm install
npm run dev
```

Deployed to GitHub Pages on push to `main` (`.github/workflows/deploy.yml`).
