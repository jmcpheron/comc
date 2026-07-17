.PHONY: chapters index-sample index-full merge export timeline knowledge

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
	@echo "Phase 2: alias merge (not yet wired)"

export:
	@echo "Phase 2: parquet -> web JSON (not yet wired)"

timeline:
	@echo "Phase 3: timeline extraction (not yet wired)"

knowledge:
	@echo "Phase 4: knowledge extraction (not yet wired)"
