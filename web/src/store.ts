import { create } from 'zustand'

type Theme = 'light' | 'dark'

interface AppState {
  /** Story position: the reader's furthest/current chapter. Unifies all views. */
  chapterCursor: number
  /** Selected entity (character/place) — used by graph/reader/timeline. */
  selectedEntityId: string | null
  theme: Theme
  setChapterCursor: (n: number) => void
  selectEntity: (id: string | null) => void
  toggleTheme: () => void
}

const storedCursor = Number(localStorage.getItem('comc.cursor')) || 1
const storedTheme = (localStorage.getItem('comc.theme') as Theme | null) ??
  (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')

export const useApp = create<AppState>((set) => ({
  chapterCursor: storedCursor,
  selectedEntityId: null,
  theme: storedTheme,
  setChapterCursor: (n) => {
    localStorage.setItem('comc.cursor', String(n))
    set({ chapterCursor: n })
  },
  selectEntity: (id) => set({ selectedEntityId: id }),
  toggleTheme: () =>
    set((s) => {
      const theme = s.theme === 'light' ? 'dark' : 'light'
      localStorage.setItem('comc.theme', theme)
      return { theme }
    }),
}))
