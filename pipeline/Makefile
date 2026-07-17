.PHONY: chapters index-sample index-full merge export intrigue fix-hotspots timeline knowledge images describe map-images

# Engravings: download originals (cached), emit web webp, caption via vision
images:
	uv run python comc_pipeline/download_images.py

describe:
	uv run python -m comc_pipeline.describe_images

# Interactive, graph-linked regions. Start with: make map-images MAP_ARGS="--chapter 1"
map-images:
	uv run --extra vision python -m comc_pipeline.map_images $(MAP_ARGS)

# Stage 0: HTML -> reader JSON + graphrag input text
chapters:
	uv run python comc_pipeline/extract_chapters.py

# Stage 2a: index chapters 1-10 only (cost/quality validation before the full run)
index-sample: chapters
	rm -rf graphrag/input && mkdir -p graphrag/input
	cp graphrag/input_all/ch00[1-9].txt graphrag/input_all/ch010.txt graphrag/input/
	uv run graphrag index --root graphrag

# Stage 2b: index the whole novel (LLM cache makes the sample chapters free)
index-full: chapters
	rm -rf graphrag/input && mkdir -p graphrag/input
	cp graphrag/input_all/*.txt graphrag/input/
	uv run graphrag index --root graphrag

# Later stages (added phase by phase):
merge:
	uv run python -m comc_pipeline.merge_aliases

export:
	uv run python -m comc_pipeline.export_web
	uv run python -m comc_pipeline.export_mentions
	uv run python -m comc_pipeline.fix_hotspot_ids
	uv run python -m comc_pipeline.export_intrigue

# Repair committed hotspot links after the alias merge changes graph slugs
fix-hotspots:
	uv run python -m comc_pipeline.fix_hotspot_ids

# Persona (intrigue-layer) data from curated/aliases.yaml
intrigue:
	uv run python -m comc_pipeline.export_intrigue

test:
	uv run python -m unittest discover -s tests

timeline:
	uv run python -m comc_pipeline.build_timeline

knowledge:
	@echo "Phase 4: knowledge extraction (not yet wired)"
