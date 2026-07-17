import { describe, expect, it } from 'vitest'

import { normalizeName, resolveGraphEntity } from '../src/lib/nameMatching'
import type { GraphEntity } from '../src/types'

function entity(
  id: string,
  name: string,
  degree: number,
  aliases: string[] = [],
): GraphEntity {
  return {
    id,
    name,
    aliases,
    degree,
    type: 'person',
    description: '',
    community: 0,
    chapters: [],
    x: 0,
    y: 0,
  }
}

describe('normalizeName', () => {
  it('folds composed and decomposed accents into one key', () => {
    expect(normalizeName('Mercédès')).toBe('mercedes')
    expect(normalizeName('Merce\u0301de\u0300s')).toBe('mercedes')
  })

  it('normalizes slug punctuation without removing semantic words', () => {
    expect(normalizeName('EDMOND-DANTÈS')).toBe('edmond dantes')
    expect(normalizeName('Madame de Villefort')).not.toBe(normalizeName('Villefort'))
  })
})

describe('resolveGraphEntity', () => {
  const entities = [
    entity('mercedes-150', 'Mercédès', 165),
    entity('mercedes-3366', 'Mercedes', 7),
    entity('other', 'Someone Else', 20),
  ]

  it('resolves a stable reader ID against legacy accent-derived graph IDs', () => {
    expect(resolveGraphEntity(entities, 'mercedes')?.id).toBe('mercedes-150')
  })

  it('prefers an exact graph ID over normalized fallback candidates', () => {
    expect(resolveGraphEntity(entities, 'mercedes-3366')?.id).toBe('mercedes-3366')
  })

  it('returns null for an unknown identity', () => {
    expect(resolveGraphEntity(entities, 'unknown')).toBeNull()
  })
})
