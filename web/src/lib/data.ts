import type { Chapter, TocEntry } from '../types'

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

const chapterCache = new Map<number, Promise<Chapter>>()
export function loadChapter(n: number): Promise<Chapter> {
  let p = chapterCache.get(n)
  if (!p) {
    p = fetchJson<Chapter>(`book/chapters/ch${String(n).padStart(3, '0')}.json`)
    chapterCache.set(n, p)
  }
  return p
}
