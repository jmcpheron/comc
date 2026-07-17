import type { GraphEntity } from '../types'

/** A stable comparison key for human names, aliases, and slug-like IDs. */
export function normalizeName(value: string): string {
  return value
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
    .replace(/\s+/g, ' ')
}

/**
 * Resolve a reader/URL identity against graph data.
 *
 * Exact stable IDs win. The normalized-name fallback keeps links working with
 * older generated graph payloads whose IDs were independently slugified (for
 * example, reader `mercedes` versus graph `mercedes-150`).
 */
export function resolveGraphEntity(
  entities: GraphEntity[],
  reference: string | null,
): GraphEntity | null {
  if (!reference) return null

  const exact = entities.find((entity) => entity.id === reference)
  if (exact) return exact

  const key = normalizeName(reference)
  if (!key) return null

  return (
    entities
      .filter((entity) =>
        [entity.name, ...entity.aliases].some((name) => normalizeName(name) === key),
      )
      .sort((left, right) => right.degree - left.degree)[0] ?? null
  )
}
