import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { loadToc } from '../lib/data'
import { useApp } from '../store'
import type { TocEntry } from '../types'

export default function TitlePage() {
  const [toc, setToc] = useState<TocEntry[] | null>(null)
  const readingPlace = useApp((s) => s.readingPlace)
  const cursor = readingPlace.chapter

  useEffect(() => {
    loadToc().then(setToc).catch(console.error)
  }, [])

  const volumes = useMemo(() => {
    if (!toc) return []
    const groups = new Map<string, TocEntry[]>()
    for (const e of toc) {
      const list = groups.get(e.volume) ?? []
      list.push(e)
      groups.set(e.volume, list)
    }
    return [...groups.entries()]
  }, [toc])

  return (
    <main className="titlepage">
      <p className="author">Alexandre Dumas</p>
      <h1>
        The Count <span className="of">of</span> Monte Cristo
      </h1>
      <p className="epigraph">
        “All human wisdom is summed up in these two words — <i>wait</i> and <i>hope</i>.”
      </p>
      <p style={{ marginTop: '1.8rem' }}>
        <Link className="resume" to={`/read/${cursor}?p=${readingPlace.paragraph}`}>
          {cursor > 1 ? `Resume — Chapter ${cursor}` : 'Begin reading'}
        </Link>
      </p>
      <div className="fleuron">❦ ❦ ❦</div>

      {!toc && <p className="loading">Setting the type…</p>}
      {volumes.map(([volume, entries]) => (
        <section className="volume-block" key={volume}>
          <h2>{volume}</h2>
          <div className="toc-grid">
            {entries.map((e) => (
              <Link className={`toc-row${e.n === cursor ? ' current' : ''}`} to={`/read/${e.n}`} key={e.n}>
                <span className="num">{e.n}</span>
                <span className="title">{e.title}</span>
                <span className="dots" />
                <span className="words">{(e.words / 1000).toFixed(1)}k</span>
              </Link>
            ))}
          </div>
        </section>
      ))}

      <footer className="colophon">
        Text and engravings from the{' '}
        <a href="https://www.gutenberg.org/ebooks/1184" target="_blank" rel="noreferrer">
          Project Gutenberg illustrated edition
        </a>{' '}
        (public domain). Relationship graph extracted with Microsoft GraphRAG.
      </footer>
    </main>
  )
}
