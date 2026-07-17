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
  /** Ordered points around the visible silhouette, normalized from 0 to 1. */
  outline?: [number, number][]
  /** Marker position on the target, normalized from 0 to 1. */
  anchor?: [number, number]
  /** Legacy rectangle retained while older generated data is being remapped. */
  box?: {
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

export type TimelinePrecision = 'exact' | 'approximate' | 'circa' | 'relative'

export interface TimelineParticipant {
  id: string
  name: string
}

export interface TimelineEvent {
  id: string
  sort_date: string
  date_label: string
  precision: TimelinePrecision
  phase: 'fall' | 'prison' | 'rebirth' | 'rome' | 'paris' | 'reckoning'
  kind: string
  title: string
  summary: string
  chapter: number
  paragraph: number
  chapter_title: string
  source_excerpt: string
  participants: TimelineParticipant[]
}

export interface TimelineData {
  generated_from: string
  chronology_note: string
  events: TimelineEvent[]
}

export interface Persona {
  alias: string
  first_chapter: number
}

/** An identity with assumed masks (from pipeline/curated/aliases.yaml personas). */
export interface PersonaRecord {
  entityId: string
  canonical: string
  personas: Persona[]
}
