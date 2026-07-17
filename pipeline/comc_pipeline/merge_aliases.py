"""Stage 3: canonicalize extracted entities using curated/aliases.yaml.

Reads the raw GraphRAG parquet, merges every entity whose title matches an
alias entry (via merge_rules.normalize/matches) into one canonical node, and
re-points relationships. Prints a triage report of what's still unmerged so
the alias table can be grown iteratively:

    make merge      # report only
    (export_web.py imports apply_merge() and uses it when rules are ready)

Merged node semantics: union of text units, summed frequency, max degree
recomputed from merged edges, longest description kept (community reports
already summarize well; concatenating 11 Dantès descriptions is noise).
"""

from __future__ import annotations

import sys
from collections import Counter
from pathlib import Path

import pandas as pd
import yaml

from . import merge_rules

REPO = Path(__file__).resolve().parents[2]
ALIASES = REPO / "pipeline" / "curated" / "aliases.yaml"
OUTPUT = REPO / "pipeline" / "graphrag" / "output"


def load_aliases() -> list[dict]:
    return yaml.safe_load(ALIASES.read_text(encoding="utf-8")) or []


def rules_ready() -> bool:
    try:
        merge_rules.normalize("Test")
        return True
    except NotImplementedError:
        return False


def build_canonical_map(titles: list[str], alias_entries: list[dict]) -> dict[str, dict]:
    """raw title -> alias entry, for every title that matches an entry."""
    by_key: dict[str, dict] = {}
    for entry in alias_entries:
        # Canonical display names are always valid surface forms, even if an
        # editor does not repeat them in the aliases list.
        for alias in [entry["canonical"], *entry.get("aliases", [])]:
            key = merge_rules.normalize(alias)
            previous = by_key.get(key)
            if previous is not None and previous["id"] != entry["id"]:
                raise ValueError(
                    f"normalized alias {key!r} belongs to both "
                    f"{previous['id']!r} and {entry['id']!r}"
                )
            by_key[key] = entry

    return {
        title: by_key[key]
        for title in titles
        if (key := merge_rules.normalize(title)) in by_key
    }


def merged_aliases(entry: dict, raw_titles: list[str]) -> list[str]:
    """Return readable aliases, deduplicated by the shared comparison key."""
    aliases: list[str] = []
    seen = {merge_rules.normalize(entry["canonical"])}
    # Prefer hand-edited spellings; append only genuinely new extracted forms.
    for alias in [*entry.get("aliases", []), *sorted(raw_titles)]:
        key = merge_rules.normalize(alias)
        if key and key not in seen:
            seen.add(key)
            aliases.append(alias)
    return aliases


def apply_merge(
    entities: pd.DataFrame, relationships: pd.DataFrame
) -> tuple[pd.DataFrame, pd.DataFrame, dict[str, dict]]:
    """Return (entities, relationships) with alias groups collapsed.

    The returned entities frame keeps the raw schema plus:
      canonical_id (slug or None), merged_aliases (surface forms folded in).
    """
    alias_entries = load_aliases()
    titles = entities["title"].tolist()
    canon = build_canonical_map(titles, alias_entries)

    ent = entities.copy()
    ent["canonical_id"] = ent["title"].map(lambda t: canon[t]["id"] if t in canon else None)

    merged_rows = []
    drop_ids = set()
    title_to_new: dict[str, str] = {}
    for entry in alias_entries:
        group = ent[ent["canonical_id"] == entry["id"]]
        if group.empty:
            continue
        primary = group.loc[group["degree"].idxmax()]
        tu = sorted({t for tus in group["text_unit_ids"] if tus is not None for t in tus})
        merged_rows.append({
            "id": primary["id"],
            "human_readable_id": primary["human_readable_id"],
            "title": entry["canonical"],
            "type": entry.get("type", str(primary["type"]).lower()).upper(),
            "description": entry.get("description", "").strip()
            or max(group["description"].fillna(""), key=len),
            "text_unit_ids": tu,
            "frequency": int(group["frequency"].sum()),
            "degree": int(group["degree"].max()),  # recomputed properly at export
            "canonical_id": entry["id"],
            "merged_aliases": merged_aliases(entry, group["title"].tolist()),
        })
        drop_ids.update(group["id"])
        for t in group["title"]:
            title_to_new[t] = entry["canonical"]

    untouched = ent[~ent["id"].isin(drop_ids)].copy()
    untouched["merged_aliases"] = [[] for _ in range(len(untouched))]
    merged_entities = pd.concat(
        [untouched, pd.DataFrame(merged_rows)], ignore_index=True
    )

    rel = relationships.copy()
    rel["source"] = rel["source"].map(lambda t: title_to_new.get(t, t))
    rel["target"] = rel["target"].map(lambda t: title_to_new.get(t, t))
    rel = rel[rel["source"] != rel["target"]]
    # collapse parallel edges: sum weights, union text units, keep longest description
    rel["_key"] = rel.apply(lambda r: tuple(sorted((r["source"], r["target"]))), axis=1)
    agg = rel.groupby("_key").agg(
        id=("id", "first"),
        human_readable_id=("human_readable_id", "first"),
        source=("source", "first"),
        target=("target", "first"),
        description=("description", lambda d: max(d.fillna(""), key=len)),
        weight=("weight", "sum"),
        text_unit_ids=("text_unit_ids", lambda col: sorted(
            {t for tus in col if tus is not None for t in tus})),
    ).reset_index(drop=True)

    return merged_entities, agg, canon


def triage_report(entities: pd.DataFrame, top: int = 40) -> None:
    unmerged = entities[entities["canonical_id"].isna() & (entities["type"] == "PERSON")]
    print(f"\n── Triage: top unmerged PERSON entities (of {len(unmerged)}) ──")
    for row in unmerged.nlargest(top, "degree").itertuples():
        print(f"  degree={row.degree:4d}  {row.title}")

    # near-duplicate candidates: same normalized key, not in any alias entry
    keys = Counter()
    by_key: dict[str, list[str]] = {}
    for t in unmerged["title"]:
        k = merge_rules.normalize(t)
        keys[k] += 1
        by_key.setdefault(k, []).append(t)
    dupes = {k: v for k, v in by_key.items() if keys[k] > 1}
    if dupes:
        print("\n── Same normalized key, no alias entry (add to aliases.yaml?) ──")
        for k, forms in sorted(dupes.items()):
            print(f"  {k}: {forms}")


def main() -> None:
    if not rules_ready():
        sys.exit(
            "merge_rules.normalize() is not implemented yet — that's the "
            "hand-written part. See pipeline/comc_pipeline/merge_rules.py."
        )
    entities = pd.read_parquet(OUTPUT / "entities.parquet")
    relationships = pd.read_parquet(OUTPUT / "relationships.parquet")
    merged_e, merged_r, canon = apply_merge(entities, relationships)
    n_folded = len(entities) - len(merged_e)
    print(f"merged {n_folded} raw entities into {sum(1 for _ in load_aliases())} "
          f"canonical identities ({len(merged_e)} entities remain, "
          f"{len(merged_r)} relationships after collapsing)")
    triage_report(merged_e)


if __name__ == "__main__":
    main()
