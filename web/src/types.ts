export interface TocEntry {
  n: number
  id: string
  title: string
  volume: string
  words: number
}

export interface Chapter {
  n: number
  id: string
  title: string
  volume: string
  paragraphs: string[]
}
