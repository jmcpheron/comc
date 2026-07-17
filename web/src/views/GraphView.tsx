import { useEffect, useMemo, useState } from 'react'
import Graph from 'graphology'
import { SigmaContainer, useLoadGraph, useRegisterEvents } from '@react-sigma/core'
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
      g.addNode(e.id, {
        label: e.name,
        x: e.x,
        y: e.y,
        size: 3 + Math.sqrt(e.degree) * 1.6,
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

function EntityCard({ entity, data }: { entity: GraphEntity; data: GraphData }) {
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
    <aside className="entity-card">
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
                  <strong>{nameOf(otherId)}</strong>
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
    </aside>
  )
}

export default function GraphView() {
  const [data, setData] = useState<GraphData | null>(null)
  const [error, setError] = useState(false)
  const selectedId = useApp((s) => s.selectedEntityId)
  const theme = useApp((s) => s.theme)

  useEffect(() => {
    loadGraph().then(setData).catch(() => setError(true))
  }, [])

  const selected = useMemo(
    () => data?.entities.find((e) => e.id === selectedId) ?? null,
    [data, selectedId],
  )

  if (error)
    return (
      <main className="load-error">
        The graph has not been indexed yet — run the pipeline to generate it.
      </main>
    )
  if (!data) return <main className="loading">Charting the connections…</main>

  return (
    <main className="graph-view">
      <SigmaContainer
        key={theme} // canvas colors are baked in at mount; remount on theme change
        className="sigma-stage"
        settings={{
          renderLabels: true,
          labelFont: 'Crimson Pro, serif',
          labelSize: 13,
          labelDensity: 0.35,
          labelRenderedSizeThreshold: 7,
          labelColor: { color: theme === 'dark' ? '#d9d2c0' : '#241f19' },
          defaultEdgeType: 'line',
        }}
      >
        <GraphLoader data={data} />
      </SigmaContainer>
      <div className="graph-legend">
        {Object.entries(TYPE_COLORS).map(([t, c]) => (
          <span key={t}>
            <i style={{ background: c }} /> {t}
          </span>
        ))}
      </div>
      {selected && <EntityCard entity={selected} data={data} />}
    </main>
  )
}
