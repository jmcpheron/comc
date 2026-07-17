import { useEffect, useMemo, useRef, useState } from 'react'
import Graph from 'graphology'
import { SigmaContainer, useLoadGraph, useRegisterEvents, useSigma } from '@react-sigma/core'
import '@react-sigma/core/lib/style.css'
import { Link } from 'react-router-dom'
import { loadGraph } from '../lib/data'
import { useApp } from '../store'
import type { GraphData, GraphEntity } from '../types'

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
      graph.mergeNodeAttributes(selectedId, { highlighted: true, size: baseSize * 1.45 })
    }
    previousId.current = selectedId
    // Wait until the selected mobile layout has its final canvas height before
    // asking Sigma to resize, render, and focus the node.
    let innerFrame = 0
    const outerFrame = requestAnimationFrame(() => {
      innerFrame = requestAnimationFrame(() => {
        sigma.refresh()
        if (!selectedId) return
        const display = sigma.getNodeDisplayData(selectedId)
        if (display) {
          sigma.getCamera().animate({ x: display.x, y: display.y, ratio: 0.32 }, { duration: 450 })
        }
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
  backHref: string
  onSelect: (id: string) => void
  onClose: () => void
}

function EntityCard({ entity, data, backHref, onSelect, onClose }: EntityCardProps) {
  const neighbors = useMemo(
    () =>
      data.relationships
        .filter((r) => r.source === entity.id || r.target === entity.id)
        .sort((a, b) => b.weight - a.weight)
        .slice(0, 8),
    [entity, data],
  )
  const nameOf = (id: string) => data.entities.find((e) => e.id === id)?.name ?? id

  return (
    <aside className="entity-card" aria-live="polite">
      <button className="entity-close" type="button" onClick={onClose} aria-label="Close entity details">
        ×
      </button>
      <p className="kicker" style={{ color: typeColor(entity.type) }}>
        {entity.type || 'entity'}
      </p>
      <h2>{entity.name}</h2>
      {entity.aliases.length > 0 && (
        <p className="aka">also: {entity.aliases.join(' · ')}</p>
      )}
      {entity.description && <p className="desc">{entity.description}</p>}
      {neighbors.length > 0 && (
        <>
          <h3>Relationships</h3>
          <ul>
            {neighbors.map((r) => {
              const otherId = r.source === entity.id ? r.target : r.source
              return (
                <li key={r.id}>
                  <button className="entity-link" type="button" onClick={() => onSelect(otherId)}>
                    {nameOf(otherId)}
                  </button>
                  <span className="rel-desc"> — {r.description}</span>
                </li>
              )
            })}
          </ul>
        </>
      )}
      {entity.chapters.length > 0 && (
        <>
          <h3>Appears in</h3>
          <p className="chapter-links">
            {entity.chapters.map((n) => (
              <Link key={n} to={`/read/${n}`}>
                {n}
              </Link>
            ))}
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
  const [error, setError] = useState(false)
  const selectedId = useApp((s) => s.selectedEntityId)
  const selectEntity = useApp((s) => s.selectEntity)
  const readingPlace = useApp((s) => s.readingPlace)
  const theme = useApp((s) => s.theme)
  const [query, setQuery] = useState('')

  useEffect(() => {
    loadGraph().then(setData).catch(() => setError(true))
  }, [])

  const selected = useMemo(
    () => data?.entities.find((e) => e.id === selectedId) ?? null,
    [data, selectedId],
  )
  const matches = useMemo(() => {
    const needle = query.trim().toLocaleLowerCase()
    if (!needle || !data) return []
    return data.entities
      .filter((entity) =>
        [entity.name, ...entity.aliases].some((name) => name.toLocaleLowerCase().includes(needle)),
      )
      .sort((a, b) => b.degree - a.degree)
      .slice(0, 7)
  }, [data, query])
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
  if (!data) return <main className="loading">Charting the connections…</main>

  return (
    <main className={`graph-view${selected ? ' has-selection' : ''}`}>
      <SigmaContainer
        key={theme} // canvas colors are baked in at mount; remount on theme change
        className="sigma-stage"
        settings={sigmaSettings}
      >
        <GraphLoader data={data} />
        <GraphSelection selectedId={selectedId} />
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
          {matches.length > 0 && (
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
      </div>
      {!selected && <p className="graph-hint">Select a name to trace its connections.</p>}
      {selected && (
        <EntityCard
          entity={selected}
          data={data}
          backHref={backHref}
          onSelect={chooseEntity}
          onClose={() => selectEntity(null)}
        />
      )}
    </main>
  )
}
