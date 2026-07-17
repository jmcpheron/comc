import { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { useApp } from '../store'
import type { Bookmark } from '../store'
import type { TocEntry } from '../types'
import { exportAnnotations, parseImport } from '../lib/share'

interface Props {
  toc: TocEntry[]
  current: number
  bookmarks: Bookmark[]
  onRemoveBookmark: (id: string) => void
  onClose: () => void
}

function excerpt(text: string, max = 96): string {
  const t = text.replace(/\s+/g, ' ').trim()
  return t.length > max ? `${t.slice(0, max - 3).trimEnd()}…` : t
}

export default function TocDrawer({ toc, current, bookmarks, onRemoveBookmark, onClose }: Props) {
  const ref = useRef<HTMLElement>(null)
  const annotations = useApp((s) => s.annotations)
  const removeAnnotation = useApp((s) => s.removeAnnotation)
  const importAnnotations = useApp((s) => s.importAnnotations)
  const fileRef = useRef<HTMLInputElement>(null)
  const [importMsg, setImportMsg] = useState<string | null>(null)

  const exportNotes = () => {
    const blob = new Blob([exportAnnotations(annotations)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = 'comc-annotations.json'
    a.click()
    URL.revokeObjectURL(url)
  }

  const importNotes = async (file: File) => {
    const items = parseImport(await file.text())
    if (!items) {
      setImportMsg('That file is not a COMC notes export.')
      return
    }
    const added = importAnnotations(items)
    setImportMsg(added ? `Imported ${added} note${added === 1 ? '' : 's'}.` : 'Nothing new to import.')
  }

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
        {annotations.length > 0 && (
          <section className="bookmark-list" aria-labelledby="marginalia-heading">
            <h2 id="marginalia-heading">Marginalia</h2>
            {annotations.map((a) => (
              <div className="bookmark-row" key={a.id}>
                <Link to={`/read/${a.chapter}?p=${a.paragraph}&note=${a.id}`} onClick={onClose}>
                  <span>Chapter {a.chapter} · ¶ {a.paragraph + 1}</span>
                  <strong>“{excerpt(a.quote, 72)}”</strong>
                  {a.note && <small>{excerpt(a.note)}</small>}
                </Link>
                <button
                  type="button"
                  onClick={() => removeAnnotation(a.id)}
                  aria-label={`Remove note in chapter ${a.chapter}`}
                  title="Remove note"
                >
                  ×
                </button>
              </div>
            ))}
          </section>
        )}

        <div className="notes-io">
          {annotations.length > 0 && (
            <button type="button" onClick={exportNotes}>
              Export notes
            </button>
          )}
          <button type="button" onClick={() => fileRef.current?.click()}>
            Import notes
          </button>
          <input
            ref={fileRef}
            type="file"
            accept="application/json"
            hidden
            onChange={(e) => {
              const file = e.target.files?.[0]
              if (file) void importNotes(file)
              e.target.value = ''
            }}
          />
          {importMsg && <small>{importMsg}</small>}
        </div>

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
