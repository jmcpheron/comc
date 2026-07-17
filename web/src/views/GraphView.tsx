import { useEffect, useMemo, useRef, useState } from 'react'
import Graph from 'graphology'
import { SigmaContainer, useLoadGraph, useRegisterEvents, useSigma } from '@react-sigma/core'
import '@react-sigma/core/lib/style.css'
import { Link } from 'react-router-dom'
import { loadGraph, loadPersonas } from '../lib/data'
import { normalizeName, resolveGraphEntity } from '../lib/nameMatching'
import { arcCompleteBy, filterGraphData, firstChapter, visibleAliases } from '../lib/spoiler'
import { selectSpoilerChapter, useApp } from '../store'
import SpoilerGate from './SpoilerGate'
import type { GraphData, GraphEntity, PersonaRecord } from '../types'

const TYPE_COLORS: Record<string, string> = {
  person: '#8d2331',
  location: '#97741f',
  organization: '#2f5d62',
  event: '#5b4a89',
  object: '#a35d2a',
}
const FALLBACK_COLOR = '#7a7264'

export function typeColor(type: string): string {
  return TYPE_COLORS[type?.toLowerCase()] ?? FALLBACK_COLOR
}

function GraphLoader({ data }: { data: GraphData }) {
  const load = useLoadGraph()
  const registerEvents = useRegisterEvents()
  const selectEntity = useApp((s) => s.selectEntity)

  useEffect(() => {
    const g = new Graph()
    for (const e of data.entities) {
      const size = 3 + Math.sqrt(e.degree) * 1.6
      g.addNode(e.id, {
        label: e.name,
        x: e.x,
        y: e.y,
        size,
        baseSize: size,
        color: typeColor(e.type),
      })
    }
    for (const r of data.relationships) {
      if (g.hasNode(r.source) && g.hasNode(r.target) && !g.hasEdge(r.source, r.target)) {
        g.addEdge(r.source, r.target, {
          size: Math.min(1 + Math.log1p(r.weight), 5),
          color: 'rgba(120, 110, 90, 0.25)',
        })
      }
    }
    load(g)
    registerEvents({
      clickNode: ({ node }) => selectEntity(node),
      clickStage: () => selectEntity(null),
    })
  }, [data, load, registerEvents, selectEntity])

  return null
}

function GraphSelection({ selectedId }: { selectedId: string | null }) {
  const sigma = useSigma()
  const previousId = useRef<string | null>(null)

  useEffect(() => {
    const graph = sigma.getGraph()
    if (previousId.current && graph.hasNode(previousId.current)) {
      const baseSize = graph.getNodeAttribute(previousId.current, 'baseSize')
      graph.mergeNodeAttributes(previousId.current, { highlighted: false, size: baseSize })
    }
    if (selectedId && graph.hasNode(selectedId)) {
      const baseSize = graph.getNodeAttribute(selectedId, 'baseSize')
      graph.mergeNodeAttributes(selectedId, { highlighted: true, size: baseSize * 1.2 })
    }
    previousId.current = selectedId
    // Wait until the selected mobile layout has its final canvas height before
    // asking Sigma to resize and render the highlighted node.
    let innerFrame = 0
    const outerFrame = requestAnimationFrame(() => {
      innerFrame = requestAnimationFrame(() => {
        sigma.refresh()
      })
    })
    return () => {
      cancelAnimationFrame(outerFrame)
      if (innerFrame) cancelAnimationFrame(innerFrame)
    }
  }, [selectedId, sigma])

  return null
}

interface EntityCardProps {
  entity: GraphEntity
  data: GraphData
  personas: PersonaRecord[]
  boundary: number
  veiled: boolean
  backHref: string
  onSelect: (id: string) => void
  onClose: () => void
}

function EntityCard({ entity, data, personas, boundary, veiled, backHref, onSelect, onClose }: EntityCardProps) {
  const neighbors = useMemo(
    () =>
      data.relationships
        .filter((r) => r.source === entity.id || r.target === entity.id)
        .sort((a, b) => b.weight - a.weight)
        .slice(0, 8),
    [entity, data],
  )
  const nameOf = (id: string) => data.entities.find((e) => e.id === id)?.name ?? id
  const aka = veiled
    ? visibleAliases(entity, personas, boundary)
    : { shown: entity.aliases, hiddenMasks: 0 }
  const visibleChapters = veiled ? entity.chapters.filter((n) => n <= boundary) : entity.chapters
  const chaptersAhead = entity.chapters.length - visibleChapters.length
  // Whole-book prose is safe only once the figure's entire arc is behind the reader.
  const descriptionSafe = !veiled || arcCompleteBy(entity, boundary)

  return (
    <aside className="entity-card" aria-live="polite">
      <button className="entity-close" type="button" onClick={onClose} aria-label="Close entity details">
        ×
      </button>
      <p className="kicker" style={{ color: typeColor(entity.type) }}>
        {entity.type || 'entity'}
      </p>
      <h2>{entity.name}</h2>
      {(aka.shown.length > 0 || aka.hiddenMasks > 0) && (
        <p className="aka">
          {aka.shown.length > 0 && <>also: {aka.shown.join(' · ')}</>}
          {aka.hiddenMasks > 0 && (
            <span className="masks-hint" title="Keep reading">
              {aka.shown.length > 0 ? ' · ' : ''}
              {aka.hiddenMasks} {aka.hiddenMasks === 1 ? 'mask' : 'masks'} yet unworn
            </span>
          )}
        </p>
      )}
      {entity.description &&
        (descriptionSafe ? (
          <p className="desc">{entity.description}</p>
        ) : (
          <SpoilerGate hint="Reveal whole-book portrait">
            <p className="desc">{entity.description}</p>
          </SpoilerGate>
        ))}
      {neighbors.length > 0 && (
        <>
          <h3>Relationships</h3>
          <ul>
            {neighbors.map((r) => {
              const otherId = r.source === entity.id ? r.target : r.source
              // A tie's merged description can quote chapters far past its first
              // meeting — only show it once the whole tie is behind the reader.
              const tieSafe = !veiled || arcCompleteBy(r, boundary)
              return (
                <li key={r.id}>
                  <button className="entity-link" type="button" onClick={() => onSelect(otherId)}>
                    {nameOf(otherId)}
                  </button>
                  {tieSafe ? (
                    <span className="rel-desc"> — {r.description}</span>
                  ) : (
                    <span className="rel-desc rel-veiled"> — their story runs past your bookmark</span>
                  )}
                </li>
              )
            })}
          </ul>
        </>
      )}
      {visibleChapters.length > 0 && (
        <>
          <h3>Appears in</h3>
          <p className="chapter-links">
            {visibleChapters.map((n) => (
              <Link key={n} to={`/read/${n}`}>
                {n}
              </Link>
            ))}
            {chaptersAhead > 0 && <span className="more-ahead">+{chaptersAhead} ahead</span>}
          </p>
        </>
      )}
      <Link className="back-to-book card-back" to={backHref}>
        ← Return to your place
      </Link>
    </aside>
  )
}

export default function GraphView() {
  const [data, setData] = useState<GraphData | null>(null)
  const [personas, setPersonas] = useState<PersonaRecord[]>([])
  const [error, setError] = useState(false)
  const selectedId = useApp((s) => s.selectedEntityId)
  const selectEntity = useApp((s) => s.selectEntity)
  const readingPlace = useApp((s) => s.readingPlace)
  const spoilerMode = useApp((s) => s.spoiler.mode)
  const boundary = useApp(selectSpoilerChapter)
  const theme = useApp((s) => s.theme)
  const [query, setQuery] = useState('')
  const veiledMode = spoilerMode !== 'off'

  useEffect(() => {
    loadGraph().then(setData).catch(() => setError(true))
    loadPersonas().then(setPersonas)
  }, [])

  // The world as of the reader's boundary — every consumer below sees only this.
  const world = useMemo(() => {
    if (!data) return null
    return veiledMode ? filterGraphData(data, boundary) : data
  }, [data, veiledMode, boundary])

  const selected = useMemo(
    () => resolveGraphEntity(world?.entities ?? [], selectedId),
    [world, selectedId],
  )
  // Selected (e.g. from an engraving hotspot) but not yet introduced: show a
  // nameless notice rather than nothing — the name itself would be the spoiler.
  const beyondVeil = useMemo(() => {
    if (!veiledMode || !selectedId || selected || !data) return null
    return resolveGraphEntity(data.entities, selectedId)
  }, [veiledMode, selectedId, selected, data])
  const matches = useMemo(() => {
    const needle = normalizeName(query)
    if (!needle || !world) return []
    return world.entities
      .filter((entity) =>
        [entity.name, ...entity.aliases].some((name) => normalizeName(name).includes(needle)),
      )
      .sort((a, b) => b.degree - a.degree)
      .slice(0, 7)
  }, [world, query])
  // Names beyond the veil surface only as a count — the names are spoilers.
  const hiddenMatches = useMemo(() => {
    const needle = normalizeName(query)
    if (!needle || !data || !world || !veiledMode) return 0
    const visible = new Set(world.entities.map((e) => e.id))
    return data.entities.filter(
      (entity) =>
        !visible.has(entity.id) &&
        [entity.name, ...entity.aliases].some((name) => normalizeName(name).includes(needle)),
    ).length
  }, [data, world, veiledMode, query])
  const sigmaSettings = useMemo(
    () => ({
      renderLabels: true,
      labelFont: 'Crimson Pro, serif',
      labelSize: 13,
      labelDensity: 0.35,
      labelRenderedSizeThreshold: 7,
      labelColor: { color: theme === 'dark' ? '#d9d2c0' : '#241f19' },
      defaultEdgeType: 'line' as const,
      // The mobile panel changes the flex layout during selection; ResizeObserver
      // supplies the real dimensions on the next frame if this mount catches it mid-reflow.
      allowInvalidContainer: true,
    }),
    [theme],
  )
  const backHref = `/read/${readingPlace.chapter}?p=${readingPlace.paragraph}`

  const chooseEntity = (id: string) => {
    selectEntity(id)
    setQuery('')
  }

  if (error)
    return (
      <main className="load-error">
        The graph has not been indexed yet — run the pipeline to generate it.
      </main>
    )
  if (!data || !world) return <main className="loading">Charting the connections…</main>

  return (
    <main className={`graph-view${selected ? ' has-selection' : ''}`}>
      <SigmaContainer
        key={`${theme}-${veiledMode ? boundary : 'all'}`} // canvas colors and the veiled node set are baked in at mount
        className="sigma-stage"
        settings={sigmaSettings}
      >
        <GraphLoader data={world} />
        <GraphSelection selectedId={selected?.id ?? null} />
      </SigmaContainer>
      <div className="graph-toolbar">
        <Link className="back-to-book" to={backHref}>
          <span aria-hidden="true">←</span> Back to book
          <small>Ch. {readingPlace.chapter} · ¶ {readingPlace.paragraph + 1}</small>
        </Link>
        <div className="entity-search">
          <label htmlFor="entity-search">Find a person, place, or thing</label>
          <input
            id="entity-search"
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && matches[0]) chooseEntity(matches[0].id)
              if (event.key === 'Escape') setQuery('')
            }}
            placeholder="Search the graph…"
            autoComplete="off"
          />
          {(matches.length > 0 || hiddenMatches > 0) && (
            <ul className="search-results">
              {matches.map((entity) => (
                <li key={entity.id}>
                  <button type="button" onClick={() => chooseEntity(entity.id)}>
                    <i style={{ background: typeColor(entity.type) }} />
                    <span>{entity.name}</span>
                    <small>{entity.type}</small>
                  </button>
                </li>
              ))}
              {hiddenMatches > 0 && (
                <li className="hidden-matches">
                  {hiddenMatches} more await{hiddenMatches === 1 ? 's' : ''} later in the story
                </li>
              )}
            </ul>
          )}
        </div>
      </div>
      <div className="graph-legend">
        {Object.entries(TYPE_COLORS).map(([t, c]) => (
          <span key={t}>
            <i style={{ background: c }} /> {t}
          </span>
        ))}
        {veiledMode && (
          <p className="veil-note">
            The world as of Ch. {boundary} — {world.entities.length.toLocaleString()} of{' '}
            {data.entities.length.toLocaleString()} figures. Keep reading.
          </p>
        )}
      </div>
      {!selected && !beyondVeil && <p className="graph-hint">Select a name to trace its connections.</p>}
      {beyondVeil && (
        <aside className="entity-card veil-notice" aria-live="polite">
          <button
            className="entity-close"
            type="button"
            onClick={() => selectEntity(null)}
            aria-label="Close entity details"
          >
            ×
          </button>
          <p className="kicker">beyond the veil</p>
          <h2>A figure not yet in your story</h2>
          <p className="desc">
            This name first enters in Chapter {firstChapter(beyondVeil)}, past your boundary of Ch.{' '}
            {boundary}. Read on — or lift the veil from the masthead.
          </p>
        </aside>
      )}
      {selected && (
        <EntityCard
          entity={selected}
          data={world}
          personas={personas}
          boundary={boundary}
          veiled={veiledMode}
          backHref={backHref}
          onSelect={chooseEntity}
          onClose={() => selectEntity(null)}
        />
      )}
    </main>
  )
}
