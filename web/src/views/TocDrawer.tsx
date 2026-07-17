import { useEffect, useMemo, useRef } from 'react'
import { Link } from 'react-router-dom'
import type { TocEntry } from '../types'

interface Props {
  toc: TocEntry[]
  current: number
  onClose: () => void
}

export default function TocDrawer({ toc, current, onClose }: Props) {
  const ref = useRef<HTMLElement>(null)

  const volumes = useMemo(() => {
    const groups = new Map<string, TocEntry[]>()
    for (const e of toc) {
      const list = groups.get(e.volume) ?? []
      list.push(e)
      groups.set(e.volume, list)
    }
    return [...groups.entries()]
  }, [toc])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    // bring the current chapter into view when the drawer opens
    ref.current?.querySelector('.current')?.scrollIntoView({ block: 'center' })
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  return (
    <>
      <div className="drawer-scrim" onClick={onClose} />
      <aside className="drawer" ref={ref} aria-label="Table of contents">
        {volumes.map(([volume, entries]) => (
          <section key={volume}>
            <h2>{volume}</h2>
            {entries.map((e) => (
              <Link
                className={`toc-row${e.n === current ? ' current' : ''}`}
                to={`/read/${e.n}`}
                key={e.n}
                onClick={onClose}
              >
                <span className="num">{e.n}</span>
                <span className="title">{e.title}</span>
              </Link>
            ))}
          </section>
        ))}
      </aside>
    </>
  )
}
