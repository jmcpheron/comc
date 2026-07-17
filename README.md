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

## Roadmap

This section is the project's tracker — check items off in the same PR that
ships them. The architecture is a **Vercel hybrid**: the static site stays
free and public; only LLM-backed endpoints go behind simple manually-issued
passwords (no OAuth). Build-time enrichment uses `gpt-5.4-mini`, runtime
queries use `gpt-5.6-terra`. Setup steps live in
[docs/vercel-setup.md](docs/vercel-setup.md).

Each block below is deliberately modular — sized so a parallel working session
can take one without stepping on the others. See
[Working in parallel](#working-in-parallel) for the conventions that keep them
independent.

### 1 · Foundations — data integrity + the Reader's Veil ✅

- [x] Unify split entities (`count`, Busoni/Wilmore/Sinbad orphans, three
      Farias, the Morrel father/son tangle) with `nomention` / `description` /
      `min_chapter` support in `curated/aliases.yaml`
- [x] Fix stale timeline ids; persona display via `{id, as}` participants
- [x] Hotspot id repair after merges (`make fix-hotspots`)
- [x] Personas export → `intrigue/personas.json`
- [x] Spoiler store + dial; gate graph, timeline, search, entity cards;
      `SpoilerGate` blur-reveal; persona-gated alias chips
- [ ] ★ Owner contribution: `resolveBoundary()` policy
      (`web/src/lib/spoiler.ts` — provisional shipped: safety-first for new visitors)
- [ ] ★ Owner contribution: `visibleAliases()` matching + "masks yet unworn"
      tease (provisional shipped: significant-word matching, tease on)

### 2 · Platform — Vercel, auth, and Ask the Abbé

The flagship dynamic feature: spoiler-bounded GraphRAG-style Q&A.

- [ ] Vercel static deploy at parity ([docs/vercel-setup.md](docs/vercel-setup.md) — needs owner login)
- [ ] Auth: `web/api/{login,logout,me}.ts`, scrypt hashes in `ACCESS_USERS`,
      HMAC HttpOnly session cookie bound to the credential entry (delete an
      entry = revoke that person), `web/scripts/hash-password.mjs`
- [ ] ★ Owner contribution: session TTL + rate-limit constants
- [ ] QA bundle: `pipeline/comc_pipeline/export_qa_bundle.py` — 596 text
      units, 768-dim truncated embeddings (~7 MB, committed under `web/api/_qa/`)
- [ ] `POST /api/ask`: embed query → cosine top-k over units with
      `chapter ≤ boundary` → context from linked entities/relationships
      (names only — descriptions are whole-book spoilers) → `gpt-5.6-terra`
      → answer with `[S1]` citations deep-linking `/read/:ch?p=:para`
- [ ] ★ Owner contribution: the system-prompt spoiler rule (the model knows
      the novel from pretraining — the prompt, not retrieval, is the defense;
      adversarial tests required)
- [ ] AskView: visible-but-locked for anonymous, inline login, boundary
      selector, citation chips
- [ ] Cutover: redirect stub on Pages, retire `deploy.yml` (rollback = one revert)

### 3 · Dossiers & the Masks

- [ ] `/entity/:id` dossier route: header, engravings featuring the entity
      (join `image-hotspots.json` by `entityId`), gated portrait, ties,
      chronicle (timeline events), chapter-presence strip, influence ranking
- [ ] Intrigue tab v1: **the Masks of Edmond Dantès** — face-down cards until
      each mask's `first_chapter`; dramatic-irony line
- [ ] `mentions/summary.json` export (per-chapter counts for presence strips)
- [ ] Grow `aliases.yaml` to the top ~30 characters (`make merge` triage:
      Albert, Andrea/Benedetto, Noirtier, Vampa, Haydée, Valentine, …)
- [ ] Retarget reader mention-clicks and timeline chips → dossier

### 4 · Ties That Bind

- [ ] `classify_relationships.py`: type the ~2,455 person↔person edges
      (family / romance / enmity / betrayal / conspiracy / service / …,
      `family_role` for trees) — batched `gpt-5.4-mini`, cached in
      `pipeline/generated/`
- [ ] Dossier ties grouped by kind; graph edge-color lens
- [ ] `curated/families.yaml` + `FamilyTree` SVG (secret edges appear at
      their `revealed_chapter` — Benedetto grows onto the Villefort tree)
- [ ] `curated/provenance.yaml`: custody chains for ~10 hero objects (the
      denunciation letter, the Spada treasure, Caderousse's diamond, the red
      silk purse, the brucine, the Pharaon…) + provenance rail on object dossiers
- [ ] Checkpoint descriptions: top ~100 entities × phase boundaries
      {13, 19, 30, 38, 101} — replaces the blur for the main cast

### 5 · Circles & Confluence

- [ ] `export_themes.py`: join `community_reports.parquet`, export levels
      0–1 only (26 + 253) with lazy per-circle findings
- [ ] Circles browser (`/themes`): rank-sorted cards → drill into children,
      members, "show on the graph" lens
- [ ] Confluence: pick 2–3 entities → common neighbors, shortest paths
      (`graphology-shortest-path`), shared circles and chapters — computed on
      the **veiled** graph so paths through unmet figures don't exist
- [ ] `curated/politics.yaml`: chapter-gated primer (Restoration, the Hundred
      Days, Noirtier vs. Villefort, Janina) + graph lens + historical timeline events

### 6 · The Atlas

- [ ] `curated/locations.yaml`: ~40 places with curated x/y on two plates
- [ ] Two engraved-style SVG plates: the Mediterranean (Marseilles inset) and
      Paris, 1838
- [ ] Atlas view: pins appear as the world expands; place cards with scene
      chapters, timeline moments, engravings
- [ ] Ask entry points on dossier / timeline / atlas ("Why did this happen?")

### The twelve ideas, mapped

| # | Idea | Lands in |
|---|------|----------|
| 1 | Following aliases / persona reveals | 1 ✅ (data) + 3 (Masks UI) |
| 2 | "Why did this happen?" Q&A | 2 (Ask) + 6 (entry points) |
| 3 | Typed relationship exploration | 4 |
| 4 | Timeline by character | 3 (chronicle) |
| 5 | Object provenance | 4 |
| 6 | Political background | 5 |
| 7 | Family trees | 4 |
| 8 | Geographic exploration | 6 |
| 9 | Themes / communities | 5 |
| 10 | Character influence | 3 (dossier) + 4 (typed) |
| 11 | Spoiler-aware reading | 1 ✅ |
| 12 | Hidden connections | 5 (Confluence) |

### Working in parallel

Conventions that keep the blocks independent enough for parallel sessions:

- **One block (or one checkbox) per branch/worktree**; check items off in the
  PR that ships them.
- **Data flows one way**: pipeline exporters write `web/public/data/…`; the
  app loads via memoized loaders in `web/src/lib/data.ts` that `.catch()` to
  a safe fallback — a view must degrade gracefully if its data file is absent,
  which is what makes independent landing order possible.
- **Everything respects the veil**: derive the boundary from
  `selectSpoilerChapter` (`web/src/store.ts`) and filter with the pure helpers
  in `web/src/lib/spoiler.ts`. Whole-book prose goes behind `SpoilerGate`.
- **Entity ids are the contract**: curated files reference graph slugs;
  extend `pipeline/tests/test_generated_data.py` with referential-integrity
  checks for any new data file, and run `make merge export` after touching
  `aliases.yaml` (regenerates graph, mentions, hotspot links together).
- **Keep both suites green**: `cd pipeline && make test` and
  `cd web && npm test && npm run build`.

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

Deployed to GitHub Pages on push to `main` (`.github/workflows/deploy.yml`),
with a Vercel deployment alongside during the platform transition — see
[docs/vercel-setup.md](docs/vercel-setup.md).
