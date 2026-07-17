import type {
  Chapter,
  ChapterMentions,
  GraphData,
  ImageDescriptions,
  ImageHotspots,
  PersonaRecord,
  TimelineData,
  TocEntry,
} from '../types'

const base = import.meta.env.BASE_URL

async function fetchJson<T>(path: string): Promise<T> {
  const res = await fetch(`${base}data/${path}`)
  if (!res.ok) throw new Error(`failed to load ${path}: ${res.status}`)
  return res.json()
}

let tocPromise: Promise<TocEntry[]> | undefined
export function loadToc(): Promise<TocEntry[]> {
  tocPromise ??= fetchJson<TocEntry[]>('book/toc.json')
  return tocPromise
}

let graphPromise: Promise<GraphData> | undefined
export function loadGraph(): Promise<GraphData> {
  graphPromise ??= Promise.all([
    fetchJson<GraphData['entities']>('graph/entities.json'),
    fetchJson<GraphData['relationships']>('graph/relationships.json'),
  ]).then(([entities, relationships]) => ({ entities, relationships }))
  return graphPromise
}

const chapterCache = new Map<number, Promise<Chapter>>()
export function loadChapter(n: number): Promise<Chapter> {
  let p = chapterCache.get(n)
  if (!p) {
    p = fetchJson<Chapter>(`book/chapters/ch${String(n).padStart(3, '0')}.json`)
    chapterCache.set(n, p)
  }
  return p
}

let imagesPromise: Promise<ImageDescriptions> | undefined
export function loadImageDescriptions(): Promise<ImageDescriptions> {
  // absent until the vision pass has run — never block on it
  imagesPromise ??= fetchJson<ImageDescriptions>('images.json').catch(() => ({}))
  return imagesPromise
}

let imageHotspotsPromise: Promise<ImageHotspots> | undefined
export function loadImageHotspots(): Promise<ImageHotspots> {
  // Annotations are curated incrementally; an unmapped image remains a normal figure.
  imageHotspotsPromise ??= fetchJson<ImageHotspots>('image-hotspots.json').catch(() => ({}))
  return imageHotspotsPromise
}

export function imageUrl(figId: string): string {
  return `${base}images/${figId}.webp`
}

const mentionsCache = new Map<number, Promise<ChapterMentions>>()
export function loadMentions(n: number): Promise<ChapterMentions> {
  let p = mentionsCache.get(n)
  if (!p) {
    p = fetchJson<ChapterMentions>(`mentions/ch${String(n).padStart(3, '0')}.json`)
      // missing mentions must never break reading
      .catch(() => ({ chapter: n, mentions: [] }))
    mentionsCache.set(n, p)
  }
  return p
}

let timelinePromise: Promise<TimelineData> | undefined
export function loadTimeline(): Promise<TimelineData> {
  timelinePromise ??= fetchJson<TimelineData>('timeline/events.json')
  return timelinePromise
}

let personasPromise: Promise<PersonaRecord[]> | undefined
export function loadPersonas(): Promise<PersonaRecord[]> {
  // Intrigue data ships separately from the graph — its absence only means
  // alias chips cannot be persona-gated, so degrade to an empty list.
  personasPromise ??= fetchJson<PersonaRecord[]>('intrigue/personas.json').catch(() => [])
  return personasPromise
}
