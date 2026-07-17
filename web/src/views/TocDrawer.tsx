import { useEffect, useMemo, useRef } from 'react'
import { Link } from 'react-router-dom'
import type { Bookmark } from '../store'
import type { TocEntry } from '../types'

interface Props {
  toc: TocEntry[]
  current: number
  bookmarks: Bookmark[]
  onRemoveBookmark: (id: string) => void
  onClose: () => void
}

export default function TocDrawer({ toc, current, bookmarks, onRemoveBookmark, onClose }: Props) {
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
    const drawer = ref.current
    const currentRow = drawer?.querySelector<HTMLElement>('.current')
    if (drawer && currentRow) {
      drawer.scrollTop = Math.max(0, currentRow.offsetTop - drawer.clientHeight / 2)
    }
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  return (
    <>
      <div className="drawer-scrim" onClick={onClose} />
      <aside className="drawer" ref={ref} aria-label="Table of contents">
        <div className="drawer-heading">
          <p>Reading room</p>
          <button type="button" onClick={onClose} aria-label="Close contents">
            ×
          </button>
        </div>
        {bookmarks.length > 0 && (
          <section className="bookmark-list" aria-labelledby="bookmarks-heading">
            <h2 id="bookmarks-heading">Bookmarks</h2>
            {bookmarks.map((bookmark) => (
              <div className="bookmark-row" key={bookmark.id}>
                <Link
                  to={`/read/${bookmark.chapter}?p=${bookmark.paragraph}`}
                  onClick={onClose}
                >
                  <span>Chapter {bookmark.chapter} · ¶ {bookmark.paragraph + 1}</span>
                  <strong>{bookmark.chapterTitle}</strong>
                  <small>{bookmark.excerpt}</small>
                </Link>
                <button
                  type="button"
                  onClick={() => onRemoveBookmark(bookmark.id)}
                  aria-label={`Remove bookmark in chapter ${bookmark.chapter}`}
                  title="Remove bookmark"
                >
                  ×
                </button>
              </div>
            ))}
          </section>
        )}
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
