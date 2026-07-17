export interface TocEntry {
  n: number
  id: string
  title: string
  volume: string
  words: number
}

export interface Figure {
  afterPara: number
  id: string
}

export interface Chapter {
  n: number
  id: string
  title: string
  volume: string
  paragraphs: string[]
  figures: Figure[]
}

/** LLM-generated engraving descriptions, keyed by figure id. */
export type ImageDescriptions = Record<string, string>

export interface ImageHotspot {
  id: string
  label: string
  kind: 'person' | 'object' | 'location' | 'detail'
  entityId: string | null
  description: string
  box: {
    x: number
    y: number
    width: number
    height: number
  }
}

/** Build-time vision annotations, keyed by figure id. */
export type ImageHotspots = Record<string, ImageHotspot[]>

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
