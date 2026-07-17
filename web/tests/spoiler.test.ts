import { describe, expect, it } from 'vitest'
import {
  arcCompleteBy,
  filterGraphData,
  firstChapter,
  introducedBy,
  LAST_CHAPTER,
  resolveBoundary,
  visibleAliases,
} from '../src/lib/spoiler'
import type { GraphData, GraphEntity, PersonaRecord } from '../src/types'

function entity(id: string, chapters: number[], aliases: string[] = []): GraphEntity {
  return {
    id,
    name: id,
    type: 'person',
    aliases,
    description: '',
    degree: 1,
    community: -1,
    chapters,
    x: 0,
    y: 0,
  }
}

const DANTES_PERSONAS: PersonaRecord[] = [
  {
    entityId: 'edmond-dantes',
    canonical: 'Edmond Dantès',
    personas: [
      { alias: 'Number 34', first_chapter: 14 },
      { alias: 'Abbé Busoni', first_chapter: 26 },
      { alias: 'Sinbad the Sailor', first_chapter: 31 },
      { alias: 'The Count of Monte Cristo', first_chapter: 31 },
      { alias: 'Lord Wilmore', first_chapter: 50 },
    ],
  },
]

const DANTES_ALIASES = [
  'Dantès',
  'Edmond',
  'The Count of Monte Cristo',
  'Count of Monte Cristo',
  'Monte Cristo',
  'The Count',
  'Count',
  'Abbé Busoni',
  'Busoni',
  'Il Signor Giacomo Busoni',
  'Lord Wilmore',
  'Wilmore',
  'Sinbad the Sailor',
  'Sinbad',
  'Signor Sinbad',
  'Number 34',
]

describe('resolveBoundary', () => {
  it('follows the reading place by default', () => {
    expect(resolveBoundary({ mode: 'follow', fixedChapter: 90 }, 6)).toBe(6)
  })
  it('uses the fixed chapter when pinned', () => {
    expect(resolveBoundary({ mode: 'fixed', fixedChapter: 40 }, 6)).toBe(40)
  })
  it('opens the whole novel when off', () => {
    expect(resolveBoundary({ mode: 'off', fixedChapter: 1 }, 6)).toBe(LAST_CHAPTER)
  })
  it('clamps malformed chapters instead of widening the veil', () => {
    expect(resolveBoundary({ mode: 'fixed', fixedChapter: 900 }, 6)).toBe(LAST_CHAPTER)
    expect(resolveBoundary({ mode: 'fixed', fixedChapter: -3 }, 6)).toBe(1)
    expect(resolveBoundary({ mode: 'follow', fixedChapter: 1 }, Number.NaN)).toBe(1)
  })
})

describe('chapter helpers', () => {
  it('reads the sorted chapters list', () => {
    const e = entity('x', [4, 9, 80])
    expect(firstChapter(e)).toBe(4)
    expect(introducedBy(e, 3)).toBe(false)
    expect(introducedBy(e, 4)).toBe(true)
    expect(arcCompleteBy(e, 79)).toBe(false)
    expect(arcCompleteBy(e, 80)).toBe(true)
  })
  it('keeps chapterless stragglers behind the veil', () => {
    const e = entity('x', [])
    expect(introducedBy(e, LAST_CHAPTER)).toBe(false)
    expect(arcCompleteBy(e, LAST_CHAPTER)).toBe(false)
  })
})

describe('filterGraphData', () => {
  const data: GraphData = {
    entities: [entity('early', [1, 50]), entity('mid', [30]), entity('late', [60])],
    relationships: [
      { id: 'r1', source: 'early', target: 'mid', description: '', weight: 1, chapters: [30] },
      { id: 'r2', source: 'early', target: 'late', description: '', weight: 1, chapters: [60] },
      // an early edge whose far endpoint arrives later must not exist yet
      { id: 'r3', source: 'mid', target: 'late', description: '', weight: 1, chapters: [30] },
    ],
  }
  it('keeps only introduced entities and fully-introduced edges', () => {
    const at30 = filterGraphData(data, 30)
    expect(at30.entities.map((e) => e.id)).toEqual(['early', 'mid'])
    expect(at30.relationships.map((r) => r.id)).toEqual(['r1'])
  })
  it('restores everything at the final chapter', () => {
    const at117 = filterGraphData(data, LAST_CHAPTER)
    expect(at117.entities).toHaveLength(3)
    expect(at117.relationships).toHaveLength(3)
  })
})

describe('visibleAliases', () => {
  const dantes = entity('edmond-dantes', [1, 117], DANTES_ALIASES)

  it('shows only true names before any mask is worn', () => {
    const { shown, hiddenMasks } = visibleAliases(dantes, DANTES_PERSONAS, 6)
    expect(shown).toEqual(['Dantès', 'Edmond'])
    expect(hiddenMasks).toBe(5)
  })
  it('reveals Busoni variants at chapter 26 but not the Count', () => {
    const { shown, hiddenMasks } = visibleAliases(dantes, DANTES_PERSONAS, 26)
    expect(shown).toContain('Abbé Busoni')
    expect(shown).toContain('Busoni')
    expect(shown).toContain('Il Signor Giacomo Busoni')
    expect(shown).not.toContain('Monte Cristo')
    expect(shown).not.toContain('The Count')
    expect(shown).not.toContain('Sinbad')
    expect(hiddenMasks).toBe(3)
  })
  it('reveals the Count and Sinbad at chapter 31, Wilmore only at 50', () => {
    const at31 = visibleAliases(dantes, DANTES_PERSONAS, 31)
    expect(at31.shown).toContain('The Count of Monte Cristo')
    expect(at31.shown).toContain('Monte Cristo')
    expect(at31.shown).toContain('Sinbad')
    expect(at31.shown).not.toContain('Wilmore')
    expect(at31.hiddenMasks).toBe(1)
    const at50 = visibleAliases(dantes, DANTES_PERSONAS, 50)
    expect(at50.shown).toEqual(DANTES_ALIASES)
    expect(at50.hiddenMasks).toBe(0)
  })
  it('leaves entities without persona records untouched', () => {
    const fernand = entity('fernand', [1, 92], ['Fernand', 'Count de Morcerf'])
    const { shown, hiddenMasks } = visibleAliases(fernand, DANTES_PERSONAS, 1)
    expect(shown).toEqual(['Fernand', 'Count de Morcerf'])
    expect(hiddenMasks).toBe(0)
  })
  it('shows everything when persona data is missing', () => {
    const { shown } = visibleAliases(dantes, [], 1)
    expect(shown).toEqual(DANTES_ALIASES)
  })
})
