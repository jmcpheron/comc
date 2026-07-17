import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { loadTimeline } from '../lib/data'
import { selectSpoilerChapter, useApp } from '../store'
import type { TimelineData, TimelineEvent } from '../types'

const PHASES = [
  { id: 'fall', years: '1815', label: 'The fall' },
  { id: 'prison', years: '1816–29', label: 'The prison' },
  { id: 'rebirth', years: '1829', label: 'The rebirth' },
  { id: 'rome', years: '1838', label: 'Rome' },
  { id: 'paris', years: '1838', label: 'Paris' },
  { id: 'reckoning', years: '1839', label: 'The reckoning' },
] as const

type PhaseId = (typeof PHASES)[number]['id']

const KIND_LABELS: Record<string, string> = {
  arrival: 'Arrival',
  betrayal: 'Betrayal',
  captivity: 'Captivity',
  discovery: 'Discovery',
  escape: 'Escape',
  hope: 'Hope',
  loss: 'Loss',
  mercy: 'Mercy',
  power: 'Power',
  reckoning: 'Reckoning',
  rescue: 'Rescue',
  revelation: 'Revelation',
}

function EventCard({ event }: { event: TimelineEvent }) {
  const selectEntity = useApp((state) => state.selectEntity)
  const precision = event.precision === 'exact' ? 'Exact date in the novel' : 'Approximate or relative date'

  return (
    <article className={`timeline-event kind-${event.kind}`} id={event.id}>
      <div className="timeline-date">
        <time dateTime={event.sort_date}>{event.date_label}</time>
        <span title={precision}>{event.precision === 'exact' ? 'documented' : event.precision}</span>
      </div>
      <div className="timeline-node" aria-hidden="true" />
      <div className="timeline-card">
        <p className="event-kind">{KIND_LABELS[event.kind] ?? event.kind}</p>
        <h2>{event.title}</h2>
        <p className="event-summary">{event.summary}</p>
        <div className="event-people" aria-label="People in this event">
          {event.participants.map((participant) => (
            <Link
              to="/graph"
              key={participant.id}
              onClick={() => selectEntity(participant.id)}
              title={`Find ${participant.name} in the graph`}
            >
              {participant.name}
            </Link>
          ))}
        </div>
        <details className="event-source">
          <summary>From chapter {event.chapter}</summary>
          <blockquote>“{event.source_excerpt}”</blockquote>
          <Link to={`/read/${event.chapter}?p=${event.paragraph}`}>
            Read “{event.chapter_title}” <span aria-hidden="true">→</span>
          </Link>
        </details>
      </div>
    </article>
  )
}

export default function Timeline() {
  const [data, setData] = useState<TimelineData | null>(null)
  const [error, setError] = useState(false)
  const [phase, setPhase] = useState<PhaseId | 'all'>('all')
  const [participant, setParticipant] = useState<string | null>(null)
  const spoilerMode = useApp((s) => s.spoiler.mode)
  const boundary = useApp(selectSpoilerChapter)
  const veiledMode = spoilerMode !== 'off'

  useEffect(() => {
    loadTimeline().then(setData).catch(() => setError(true))
  }, [])

  // Everything below reads the veiled chronology, so participant chips and
  // phase counts cannot leak names or moments from beyond the boundary.
  const chronicle = useMemo(() => {
    if (!data) return []
    return veiledMode ? data.events.filter((event) => event.chapter <= boundary) : data.events
  }, [data, veiledMode, boundary])
  const beyondCount = data ? data.events.length - chronicle.length : 0

  const popularParticipants = useMemo(() => {
    const counts = new Map<string, { id: string; name: string; count: number }>()
    for (const event of chronicle) {
      for (const person of event.participants) {
        const current = counts.get(person.id)
        counts.set(person.id, { ...person, count: (current?.count ?? 0) + 1 })
      }
    }
    return [...counts.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name)).slice(0, 8)
  }, [chronicle])

  const visibleEvents = useMemo(
    () =>
      chronicle.filter(
        (event) =>
          (phase === 'all' || event.phase === phase) &&
          (!participant || event.participants.some((person) => person.id === participant)),
      ),
    [chronicle, participant, phase],
  )

  if (error) return <main className="load-error">The chronology could not be opened.</main>
  if (!data) return <main className="loading">Unrolling the years…</main>

  return (
    <main className="timeline-view">
      <header className="timeline-hero">
        <p className="timeline-kicker">A chronology of the novel</p>
        <h1>
          <span>1815</span> <i aria-hidden="true">→</i> <span>1839</span>
        </h1>
        <p className="timeline-deck">
          Twenty-four years of imprisonment, reinvention, vengeance, and grace—anchored to the words of the book.
        </p>
        {veiledMode ? (
          <p className="spoiler-note veiled">
            Through Chapter {boundary}
            {beyondCount > 0 &&
              ` · ${beyondCount} ${beyondCount === 1 ? 'moment lies' : 'moments lie'} beyond your bookmark`}
          </p>
        ) : (
          <p className="spoiler-note">Complete chronology · contains major spoilers</p>
        )}
      </header>

      <div className="year-ruler" aria-hidden="true">
        {[1815, 1820, 1825, 1830, 1835, 1839].map((year) => (
          <span key={year}>{year}</span>
        ))}
      </div>

      <nav className="phase-filter" aria-label="Timeline periods">
        <button className={phase === 'all' ? 'active' : ''} type="button" onClick={() => setPhase('all')}>
          <strong>All years</strong>
          <span>{chronicle.length} moments</span>
        </button>
        {PHASES.map((item) => {
          const count = chronicle.filter((event) => event.phase === item.id).length
          return (
            <button
              className={phase === item.id ? 'active' : ''}
              type="button"
              key={item.id}
              onClick={() => setPhase(item.id)}
            >
              <strong>{item.label}</strong>
              <span>{item.years} · {count}</span>
            </button>
          )
        })}
      </nav>

      <section className="timeline-tools" aria-label="Filter the chronology by person">
        <div>
          <p>Follow a life</p>
          <div className="person-filter">
            {popularParticipants.map((person) => (
              <button
                type="button"
                className={participant === person.id ? 'active' : ''}
                key={person.id}
                onClick={() => setParticipant(participant === person.id ? null : person.id)}
              >
                {person.name} <span>{person.count}</span>
              </button>
            ))}
          </div>
        </div>
        <details className="chronology-note">
          <summary>On the dates</summary>
          <p>{data.chronology_note}</p>
        </details>
      </section>

      <p className="timeline-result" aria-live="polite">
        Showing {visibleEvents.length} {visibleEvents.length === 1 ? 'moment' : 'moments'}
        {participant ? ` involving ${popularParticipants.find((person) => person.id === participant)?.name ?? 'this person'}` : ''}.
        {(phase !== 'all' || participant) && (
          <button type="button" onClick={() => { setPhase('all'); setParticipant(null) }}>
            Clear filters
          </button>
        )}
      </p>

      <section className="timeline-list" aria-label="Story events">
        {visibleEvents.map((event) => <EventCard event={event} key={event.id} />)}
      </section>

      <footer className="timeline-footer">
        <span aria-hidden="true">❦</span>
        <p>Every quotation links back to its place in the public-domain text.</p>
      </footer>
    </main>
  )
}
