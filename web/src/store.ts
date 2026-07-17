import { create } from 'zustand'
import { DEFAULT_SPOILER, resolveBoundary, type SpoilerState } from './lib/spoiler'

type Theme = 'light' | 'dark'

export interface ReadingPlace {
  chapter: number
  paragraph: number
  updatedAt: number
}

export interface Bookmark {
  id: string
  chapter: number
  paragraph: number
  chapterTitle: string
  excerpt: string
  createdAt: number
}

export interface Annotation {
  id: string
  chapter: number
  /** Single paragraph — selections crossing paragraphs clamp to the start paragraph. */
  paragraph: number
  /** Plain-text offsets into the paragraph <p>.textContent. */
  start: number
  end: number
  /** Exact highlighted text plus 16 chars of context each side, for re-anchoring. */
  quote: string
  prefix: string
  suffix: string
  /** Empty string = highlight without a comment. */
  note: string
  createdAt: number
  updatedAt: number
}

interface AppState {
  /** Exact reading position, persisted locally for resume and graph return links. */
  readingPlace: ReadingPlace
  /** Kept as a convenience for views that only care about the chapter. */
  chapterCursor: number
  bookmarks: Bookmark[]
  annotations: Annotation[]
  /** Selected entity (character/place) — used by graph/reader/timeline. */
  selectedEntityId: string | null
  /** The reader's veil — how far into the novel the interface may reveal. */
  spoiler: SpoilerState
  theme: Theme
  setSpoiler: (spoiler: SpoilerState) => void
  setReadingPlace: (chapter: number, paragraph: number) => void
  setChapterCursor: (n: number) => void
  toggleBookmark: (bookmark: Omit<Bookmark, 'id' | 'createdAt'>) => void
  removeBookmark: (id: string) => void
  /** Returns the new annotation's id so callers can open the note panel on it. */
  addAnnotation: (a: Omit<Annotation, 'id' | 'createdAt' | 'updatedAt'>) => string
  updateAnnotationNote: (id: string, note: string) => void
  removeAnnotation: (id: string) => void
  /** Merge imported annotations, skipping ids that already exist. Returns count added. */
  importAnnotations: (items: Annotation[]) => number
  selectEntity: (id: string | null) => void
  toggleTheme: () => void
}

const PLACE_KEY = 'comc.reading-place'
const LEGACY_CURSOR_KEY = 'comc.cursor'
const BOOKMARKS_KEY = 'comc.bookmarks'
const ANNOTATIONS_KEY = 'comc.annotations'
const SPOILER_KEY = 'comc.spoiler'

function validChapter(value: unknown): value is number {
  return Number.isInteger(value) && Number(value) >= 1 && Number(value) <= 117
}

function loadReadingPlace(): ReadingPlace {
  try {
    const parsed = JSON.parse(localStorage.getItem(PLACE_KEY) ?? 'null') as Partial<ReadingPlace> | null
    if (parsed && validChapter(parsed.chapter)) {
      return {
        chapter: parsed.chapter,
        paragraph: Number.isInteger(parsed.paragraph) && Number(parsed.paragraph) >= 0 ? Number(parsed.paragraph) : 0,
        updatedAt: Number(parsed.updatedAt) || Date.now(),
      }
    }
  } catch {
    // Ignore malformed local state and fall back to the older chapter-only key.
  }
  const legacyChapter = Number(localStorage.getItem(LEGACY_CURSOR_KEY))
  return { chapter: validChapter(legacyChapter) ? legacyChapter : 1, paragraph: 0, updatedAt: Date.now() }
}

function loadSpoiler(): SpoilerState {
  try {
    const parsed = JSON.parse(localStorage.getItem(SPOILER_KEY) ?? 'null') as Partial<SpoilerState> | null
    if (parsed && (parsed.mode === 'follow' || parsed.mode === 'fixed' || parsed.mode === 'off')) {
      return {
        mode: parsed.mode,
        fixedChapter: validChapter(parsed.fixedChapter) ? parsed.fixedChapter : 1,
      }
    }
  } catch {
    // Malformed local state must never widen the veil — fall through to default.
  }
  return DEFAULT_SPOILER
}

function loadBookmarks(): Bookmark[] {
  try {
    const parsed = JSON.parse(localStorage.getItem(BOOKMARKS_KEY) ?? '[]')
    if (!Array.isArray(parsed)) return []
    return parsed.filter(
      (item): item is Bookmark =>
        typeof item?.id === 'string' &&
        validChapter(item?.chapter) &&
        Number.isInteger(item?.paragraph) &&
        item.paragraph >= 0 &&
        typeof item?.chapterTitle === 'string' &&
        typeof item?.excerpt === 'string',
    )
  } catch {
    return []
  }
}

export function isValidAnnotation(item: unknown): item is Annotation {
  const a = item as Partial<Annotation> | null
  return (
    typeof a?.id === 'string' &&
    validChapter(a?.chapter) &&
    Number.isInteger(a?.paragraph) && Number(a?.paragraph) >= 0 &&
    Number.isInteger(a?.start) && Number(a?.start) >= 0 &&
    Number.isInteger(a?.end) && Number(a?.end) > Number(a?.start) &&
    typeof a?.quote === 'string' && a.quote.length > 0 &&
    typeof a?.prefix === 'string' &&
    typeof a?.suffix === 'string' &&
    typeof a?.note === 'string'
  )
}

function sortAnnotations(items: Annotation[]): Annotation[] {
  return [...items].sort(
    (a, b) => a.chapter - b.chapter || a.paragraph - b.paragraph || a.start - b.start,
  )
}

function loadAnnotations(): Annotation[] {
  try {
    const parsed = JSON.parse(localStorage.getItem(ANNOTATIONS_KEY) ?? '[]')
    if (!Array.isArray(parsed)) return []
    return sortAnnotations(parsed.filter(isValidAnnotation))
  } catch {
    return []
  }
}

function persistAnnotations(items: Annotation[]): void {
  localStorage.setItem(ANNOTATIONS_KEY, JSON.stringify(items))
}

const initialPlace = loadReadingPlace()
const storedTheme = (localStorage.getItem('comc.theme') as Theme | null) ??
  (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')

export const useApp = create<AppState>((set) => ({
  readingPlace: initialPlace,
  chapterCursor: initialPlace.chapter,
  bookmarks: loadBookmarks(),
  annotations: loadAnnotations(),
  selectedEntityId: null,
  spoiler: loadSpoiler(),
  theme: storedTheme,
  setSpoiler: (spoiler) =>
    set(() => {
      localStorage.setItem(SPOILER_KEY, JSON.stringify(spoiler))
      return { spoiler }
    }),
  setReadingPlace: (chapter, paragraph) =>
    set((state) => {
      if (state.readingPlace.chapter === chapter && state.readingPlace.paragraph === paragraph) return state
      const readingPlace = { chapter, paragraph, updatedAt: Date.now() }
      localStorage.setItem(PLACE_KEY, JSON.stringify(readingPlace))
      localStorage.setItem(LEGACY_CURSOR_KEY, String(chapter))
      return { readingPlace, chapterCursor: chapter }
    }),
  setChapterCursor: (chapter) =>
    set(() => {
      const readingPlace = { chapter, paragraph: 0, updatedAt: Date.now() }
      localStorage.setItem(PLACE_KEY, JSON.stringify(readingPlace))
      localStorage.setItem(LEGACY_CURSOR_KEY, String(chapter))
      return { readingPlace, chapterCursor: chapter }
    }),
  toggleBookmark: (bookmark) =>
    set((state) => {
      const existing = state.bookmarks.find(
        (item) => item.chapter === bookmark.chapter && item.paragraph === bookmark.paragraph,
      )
      const bookmarks = existing
        ? state.bookmarks.filter((item) => item.id !== existing.id)
        : [
            ...state.bookmarks,
            {
              ...bookmark,
              id: `${bookmark.chapter}:${bookmark.paragraph}`,
              createdAt: Date.now(),
            },
          ].sort((a, b) => a.chapter - b.chapter || a.paragraph - b.paragraph)
      localStorage.setItem(BOOKMARKS_KEY, JSON.stringify(bookmarks))
      return { bookmarks }
    }),
  removeBookmark: (id) =>
    set((state) => {
      const bookmarks = state.bookmarks.filter((item) => item.id !== id)
      localStorage.setItem(BOOKMARKS_KEY, JSON.stringify(bookmarks))
      return { bookmarks }
    }),
  addAnnotation: (a) => {
    const id = crypto.randomUUID()
    const now = Date.now()
    set((state) => {
      const annotations = sortAnnotations([
        ...state.annotations,
        { ...a, id, createdAt: now, updatedAt: now },
      ])
      persistAnnotations(annotations)
      return { annotations }
    })
    return id
  },
  updateAnnotationNote: (id, note) =>
    set((state) => {
      const annotations = state.annotations.map((item) =>
        item.id === id ? { ...item, note, updatedAt: Date.now() } : item,
      )
      persistAnnotations(annotations)
      return { annotations }
    }),
  removeAnnotation: (id) =>
    set((state) => {
      const annotations = state.annotations.filter((item) => item.id !== id)
      persistAnnotations(annotations)
      return { annotations }
    }),
  importAnnotations: (items) => {
    let added = 0
    set((state) => {
      const existing = new Set(state.annotations.map((item) => item.id))
      const fresh = items.filter((item) => isValidAnnotation(item) && !existing.has(item.id))
      added = fresh.length
      if (!added) return state
      const annotations = sortAnnotations([...state.annotations, ...fresh])
      persistAnnotations(annotations)
      return { annotations }
    })
    return added
  },
  selectEntity: (id) => set({ selectedEntityId: id }),
  toggleTheme: () =>
    set((state) => {
      const theme = state.theme === 'light' ? 'dark' : 'light'
      localStorage.setItem('comc.theme', theme)
      return { theme }
    }),
}))

/** The chapter through which every view may reveal the story. */
export const selectSpoilerChapter = (state: AppState): number =>
  resolveBoundary(state.spoiler, state.readingPlace.chapter)
