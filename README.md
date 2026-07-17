# The Count of Monte Cristo — Explorer

An interface for exploring Alexandre Dumas's *The Count of Monte Cristo*: a
[Microsoft GraphRAG](https://microsoft.github.io/graphrag/)-powered character
relationship graph, a chapter reader, a story timeline (1815–1839), and an
intrigue layer tracking aliases and who-knows-what-when.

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
```

## Web quickstart

```sh
cd web
npm install
npm run dev
```

Deployed to GitHub Pages on push to `main` (`.github/workflows/deploy.yml`).
