"""Stage 4: GraphRAG parquet -> web-ready JSON in web/public/data/graph/.

Applies the curated alias merge (Stage 3), then exports the canonical graph.
Layout is precomputed here so the client only renders.
"""

from __future__ import annotations

import json
import re
import unicodedata
from pathlib import Path

import networkx as nx
import pandas as pd

from comc_pipeline import merge_aliases

REPO = Path(__file__).resolve().parents[2]
OUTPUT = REPO / "pipeline" / "graphrag" / "output"
WEB_GRAPH = REPO / "web" / "public" / "data" / "graph"

# Below this degree, minor entities are dropped from the web export (the full
# set stays in the parquet). Keeps the payload and the canvas legible.
MIN_DEGREE = 2


def slugify(title: str) -> str:
    norm = unicodedata.normalize("NFKD", title).encode("ascii", "ignore").decode()
    return re.sub(r"[^a-z0-9]+", "-", norm.lower()).strip("-") or title


def aslist(v) -> list:
    """Parquet list columns come back as numpy arrays (or None/NaN)."""
    if v is None or (not hasattr(v, "__len__") and pd.isna(v)):
        return []
    return list(v)


def chapter_of(doc_title: str) -> int:
    m = re.match(r"ch(\d+)\.txt", doc_title)
    return int(m.group(1)) if m else 0


def main() -> None:
    entities = pd.read_parquet(OUTPUT / "entities.parquet")
    relationships = pd.read_parquet(OUTPUT / "relationships.parquet")
    communities = pd.read_parquet(OUTPUT / "communities.parquet")
    text_units = pd.read_parquet(OUTPUT / "text_units.parquet")
    documents = pd.read_parquet(OUTPUT / "documents.parquet")

    # text unit id -> chapter number
    doc_chapter = {row.id: chapter_of(row.title) for row in documents.itertuples()}
    tu_chapter = {row.id: doc_chapter.get(row.document_id, 0) for row in text_units.itertuples()}

    def chapters_for(text_unit_ids) -> list[int]:
        chs = {tu_chapter.get(tid, 0) for tid in aslist(text_unit_ids)}
        return sorted(c for c in chs if c)

    # Alias merge (Stage 3) — no-op until merge_rules is implemented
    if merge_aliases.rules_ready():
        entities, relationships, _ = merge_aliases.apply_merge(entities, relationships)
        # recompute degree from the merged edge list (max-of-group undercounts)
        deg = pd.concat([relationships["source"], relationships["target"]]).value_counts()
        entities["degree"] = entities["title"].map(deg).fillna(0).astype(int)
        print(f"alias merge applied: {len(entities)} entities after merging")
    else:
        entities = entities.copy()
        entities["canonical_id"] = None
        entities["merged_aliases"] = [[] for _ in range(len(entities))]
        print("alias merge SKIPPED (merge_rules not implemented yet) — raw export")

    # entity title -> leaf community id
    entity_community: dict[str, int] = {}
    for row in communities.sort_values("level").itertuples():
        for eid in aslist(row.entity_ids):
            entity_community[eid] = int(row.community)  # deeper levels overwrite

    # Curated identities are reader link targets and must remain addressable
    # even when their merged graph degree falls below the visual-noise cutoff.
    kept = entities[
        (entities["degree"] >= MIN_DEGREE) | entities["canonical_id"].notna()
    ].copy()
    # canonical (curated) entities keep their stable id; the rest get slugs
    kept["slug"] = kept.apply(
        lambda r: r["canonical_id"] or slugify(r["title"]), axis=1
    )
    # slug collisions (rare pre-merge): disambiguate with the readable id
    dupes = kept["slug"].duplicated(keep=False)
    kept.loc[dupes, "slug"] = kept.loc[dupes].apply(
        lambda r: f"{r['slug']}-{r['human_readable_id']}", axis=1
    )
    slug_of_title = dict(zip(kept["title"], kept["slug"]))

    # layout on the kept subgraph
    g = nx.Graph()
    g.add_nodes_from(kept["slug"])
    edge_rows = []
    for row in relationships.itertuples():
        s, t = slug_of_title.get(row.source), slug_of_title.get(row.target)
        if s and t and s != t:
            edge_rows.append((s, t, float(row.weight), row))
            g.add_edge(s, t, weight=float(row.weight))
    # ForceAtlas2 spreads hub-dominated graphs (Dantès touches half the nodes)
    # far better than spring layout; linlog + distributed_action tame the hubs.
    pos = nx.forceatlas2_layout(
        g, seed=42, max_iter=500, scaling_ratio=4.0,
        strong_gravity=True, distributed_action=True, linlog=True, weight=None,
    )

    # A curated entry may clamp chapter presence: a blended node (e.g. bare
    # "Morrel") can inherit text units from before the character enters.
    min_chapter = {
        e["id"]: int(e["min_chapter"])
        for e in merge_aliases.load_aliases()
        if e.get("min_chapter")
    }

    entities_json = []
    for row in kept.itertuples():
        x, y = pos.get(row.slug, (0.0, 0.0))
        chapters = chapters_for(row.text_unit_ids)
        floor = min_chapter.get(row.canonical_id)
        if floor:
            chapters = [c for c in chapters if c >= floor]
        entities_json.append({
            "id": row.slug,
            "name": row.title.title() if row.title.isupper() else row.title,
            "type": (row.type or "").lower(),
            "aliases": list(row.merged_aliases),
            "description": row.description or "",
            "degree": int(row.degree),
            "community": entity_community.get(row.id, -1),
            "chapters": chapters,
            "x": round(float(x) * 100, 2),
            "y": round(float(y) * 100, 2),
        })

    relationships_json = [
        {
            "id": f"r{row.human_readable_id}",
            "source": s,
            "target": t,
            "description": row.description or "",
            "weight": w,
            "chapters": chapters_for(row.text_unit_ids),
        }
        for s, t, w, row in edge_rows
    ]

    slug_of_gid = dict(zip(kept["id"], kept["slug"]))
    communities_json = [
        {
            "id": int(row.community),
            "level": int(row.level),
            "parent": int(row.parent),
            "title": row.title,
            "entityIds": [slug_of_gid[e] for e in aslist(row.entity_ids) if e in slug_of_gid],
        }
        for row in communities.itertuples()
    ]

    WEB_GRAPH.mkdir(parents=True, exist_ok=True)
    for name, payload in [
        ("entities", entities_json),
        ("relationships", relationships_json),
        ("communities", communities_json),
    ]:
        (WEB_GRAPH / f"{name}.json").write_text(
            json.dumps(payload, ensure_ascii=False, allow_nan=False), encoding="utf-8"
        )

    print(f"exported {len(entities_json)} entities ({len(entities)} raw), "
          f"{len(relationships_json)} relationships, {len(communities_json)} communities")


if __name__ == "__main__":
    main()
