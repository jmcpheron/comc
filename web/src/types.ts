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

export interface GraphEntity {
  id: string
  name: string
  type: string
  aliases: string[]
  description: string
  degree: number
  community: number
  chapters: number[]
  x: number
  y: number
}

export interface GraphRelationship {
  id: string
  source: string
  target: string
  description: string
  weight: number
  chapters: number[]
}

export interface GraphData {
  entities: GraphEntity[]
  relationships: GraphRelationship[]
}

export interface Mention {
  para: number
  entityId: string
  start: number
  end: number
  surface: string
}

export interface ChapterMentions {
  chapter: number
  mentions: Mention[]
}
