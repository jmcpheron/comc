import { create } from 'zustand'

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

interface AppState {
  /** Exact reading position, persisted locally for resume and graph return links. */
  readingPlace: ReadingPlace
  /** Kept as a convenience for views that only care about the chapter. */
  chapterCursor: number
  bookmarks: Bookmark[]
  /** Selected entity (character/place) — used by graph/reader/timeline. */
  selectedEntityId: string | null
  theme: Theme
  setReadingPlace: (chapter: number, paragraph: number) => void
  setChapterCursor: (n: number) => void
  toggleBookmark: (bookmark: Omit<Bookmark, 'id' | 'createdAt'>) => void
  removeBookmark: (id: string) => void
  selectEntity: (id: string | null) => void
  toggleTheme: () => void
}

const PLACE_KEY = 'comc.reading-place'
const LEGACY_CURSOR_KEY = 'comc.cursor'
const BOOKMARKS_KEY = 'comc.bookmarks'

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

const initialPlace = loadReadingPlace()
const storedTheme = (localStorage.getItem('comc.theme') as Theme | null) ??
  (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')

export const useApp = create<AppState>((set) => ({
  readingPlace: initialPlace,
  chapterCursor: initialPlace.chapter,
  bookmarks: loadBookmarks(),
  selectedEntityId: null,
  theme: storedTheme,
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
  selectEntity: (id) => set({ selectedEntityId: id }),
  toggleTheme: () =>
    set((state) => {
      const theme = state.theme === 'light' ? 'dark' : 'light'
      localStorage.setItem('comc.theme', theme)
      return { theme }
    }),
}))
