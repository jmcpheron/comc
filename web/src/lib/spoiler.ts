/** The reader's veil: pure helpers that keep every view behind one spoiler
 * boundary. Entities and relationships carry `chapters` (sorted ascending,
 * from the pipeline), so "introduced" means first chapter ≤ the boundary.
 */

import type { GraphData, GraphEntity, PersonaRecord } from '../types'

export const LAST_CHAPTER = 117

export type SpoilerMode = 'follow' | 'fixed' | 'off'

export interface SpoilerState {
  /** follow = veil tracks the reading place; fixed = "I've read through Ch. N";
   *  off = show the whole novel. */
  mode: SpoilerMode
  /** Only consulted when mode === 'fixed'. */
  fixedChapter: number
}

export const DEFAULT_SPOILER: SpoilerState = { mode: 'follow', fixedChapter: 1 }

/* ────────────────────────────────────────────────────────────────────────────
 * ★ YOUR CONTRIBUTION: resolveBoundary()
 *
 * The single sentence of policy the whole veil hangs on: given the reader's
 * spoiler setting and their bookmark, through which chapter is the world
 * visible? Every view calls this — graph, timeline, entity cards, search.
 *
 * Contract:
 *   - Return a chapter number 1..LAST_CHAPTER. Never throw.
 *   - `readingChapter` is the bookmark chapter (defaults to 1 for a visitor
 *     who has never opened the reader).
 *
 * The decisions that are yours (~5 lines):
 *   1. FIRST VISIT — in 'follow' mode a brand-new visitor has readingChapter
 *      1, so the site opens almost empty (42 of 3,014 figures). Safety-first
 *      says that's correct: nothing can be spoiled. Curiosity-first says a
 *      newcomer should glimpse the richness before committing. Options: keep
 *      the strict veil (provisional choice), or treat "never read, still at
 *      ch. 1 ¶ 0" as unveiled until they start reading.
 *   2. CLAMPING — trust `fixedChapter` or clamp it into range (provisional:
 *      clamp; malformed localStorage should never widen the veil).
 *
 * Provisional implementation below is safety-first. Revise to taste.
 * ──────────────────────────────────────────────────────────────────────────── */
export function resolveBoundary(spoiler: SpoilerState, readingChapter: number): number {
  if (spoiler.mode === 'off') return LAST_CHAPTER
  const chapter = spoiler.mode === 'fixed' ? spoiler.fixedChapter : readingChapter
  return Math.min(Math.max(Math.trunc(chapter) || 1, 1), LAST_CHAPTER)
}

interface Chaptered {
  chapters: number[]
}

/** First chapter something is mentioned in; Infinity when the pipeline has no
 * chapter data for it (safer to keep such stragglers behind the veil). */
export function firstChapter(item: Chaptered): number {
  return item.chapters.length > 0 ? item.chapters[0] : Number.POSITIVE_INFINITY
}

export function lastChapter(item: Chaptered): number {
  return item.chapters.length > 0 ? item.chapters[item.chapters.length - 1] : Number.POSITIVE_INFINITY
}

export function introducedBy(item: Chaptered, boundary: number): boolean {
  return firstChapter(item) <= boundary
}

/** True when everything the book has to say about this item lies within the
 * boundary — its whole-book description can be shown without a gate. */
export function arcCompleteBy(item: Chaptered, boundary: number): boolean {
  return lastChapter(item) <= boundary
}

/** The world as of a chapter: entities introduced by the boundary, and edges
 * both of whose endpoints survive. An edge through an unintroduced figure must
 * not exist, not merely be hidden. */
export function filterGraphData(data: GraphData, boundary: number): GraphData {
  const entities = data.entities.filter((e) => introducedBy(e, boundary))
  const kept = new Set(entities.map((e) => e.id))
  const relationships = data.relationships.filter(
    (r) => introducedBy(r, boundary) && kept.has(r.source) && kept.has(r.target),
  )
  return { entities, relationships }
}

const INSIGNIFICANT_WORDS = new Set(['the', 'of', 'a', 'il', 'signor', 'le', 'la'])

function significantWords(value: string): Set<string> {
  return new Set(
    value
      .normalize('NFKD')
      .replace(/[̀-ͯ]/g, '')
      .toLowerCase()
      .split(/[^\w]+/)
      .filter((w) => w && !INSIGNIFICANT_WORDS.has(w)),
  )
}

export interface VisibleAliases {
  shown: string[]
  /** Personas whose masks the reader has not yet seen worn. */
  hiddenMasks: number
}

/* ────────────────────────────────────────────────────────────────────────────
 * ★ YOUR CONTRIBUTION: visibleAliases()
 *
 * Today the entity card prints every alias — "also: The Count of Monte
 * Cristo · Abbé Busoni · Sinbad the Sailor…" — at chapter 1, which gives away
 * the novel's best secret in one line. This function decides which alias
 * chips a reader at `boundary` may see.
 *
 * Contract:
 *   - Return aliases to display (subset of entity.aliases, original order)
 *     plus a count of personas still hidden. Never throw.
 *   - `personas` may be empty (data missing) — then nothing can be gated and
 *     all aliases show.
 *   - Spelling variants ("Dantès", "Edmond") are not masks and always show.
 *
 * The decisions that are yours (~10 lines):
 *   1. MATCHING — persona entries name one surface ("Abbé Busoni") but the
 *      alias list has cousins ("Busoni", "Il Signor Giacomo Busoni", "Monte
 *      Cristo"). Provisional rule: an alias belongs to a persona when they
 *      share a significant word; it is hidden until that persona's
 *      first_chapter. Tighten or replace as you see fit.
 *   2. THE TEASE — does the card hint that masks exist ("2 masks not yet
 *      worn")? A count builds anticipation but is itself a whisper of a
 *      secret. Provisional: return the count and let the card decide.
 * ──────────────────────────────────────────────────────────────────────────── */
export function visibleAliases(
  entity: GraphEntity,
  personas: PersonaRecord[],
  boundary: number,
): VisibleAliases {
  const record = personas.find((p) => p.entityId === entity.id)
  if (!record) return { shown: entity.aliases, hiddenMasks: 0 }

  const masks = record.personas.map((p) => ({
    words: significantWords(p.alias),
    unworn: p.first_chapter > boundary,
  }))
  const shown = entity.aliases.filter((alias) => {
    const words = significantWords(alias)
    const owners = masks.filter((m) => [...m.words].some((w) => words.has(w)))
    if (owners.length === 0) return true
    // an alias shows once the EARLIEST persona it could belong to is worn
    return owners.some((m) => !m.unworn)
  })
  const hiddenMasks = masks.filter((m) => m.unworn).length
  return { shown, hiddenMasks }
}
