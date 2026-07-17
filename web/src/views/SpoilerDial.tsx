import { useEffect, useRef, useState } from 'react'
import { loadToc } from '../lib/data'
import { selectSpoilerChapter, useApp } from '../store'
import type { SpoilerMode } from '../lib/spoiler'
import type { TocEntry } from '../types'

/** Masthead control for the reader's veil: follow the bookmark, pin a chapter,
 * or lift the veil entirely. Present on every view — the boundary is a global
 * promise, not a per-view filter. */
export default function SpoilerDial() {
  const spoiler = useApp((s) => s.spoiler)
  const setSpoiler = useApp((s) => s.setSpoiler)
  const readingChapter = useApp((s) => s.readingPlace.chapter)
  const boundary = useApp(selectSpoilerChapter)
  const [open, setOpen] = useState(false)
  const [toc, setToc] = useState<TocEntry[]>([])
  const rootRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (open) loadToc().then(setToc).catch(() => setToc([]))
  }, [open])

  useEffect(() => {
    if (!open) return
    const onPointerDown = (event: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) setOpen(false)
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('mousedown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [open])

  const choose = (mode: SpoilerMode) =>
    setSpoiler({
      mode,
      // Pinning starts from wherever the veil currently sits — the least
      // surprising seed for "I've read through…".
      fixedChapter: mode === 'fixed' ? (spoiler.mode === 'fixed' ? spoiler.fixedChapter : boundary) : spoiler.fixedChapter,
    })

  const lifted = spoiler.mode === 'off'

  return (
    <div className="spoiler-dial" ref={rootRef}>
      <button
        type="button"
        className={`veil-pill${lifted ? ' lifted' : ''}`}
        aria-expanded={open}
        title="The reader's veil — how much of the story the site may reveal"
        onClick={() => setOpen((v) => !v)}
      >
        <span aria-hidden="true">❧</span> {lifted ? 'Veil lifted' : `Ch. ${boundary}`}
      </button>
      {open && (
        <div className="veil-popover" role="group" aria-label="Spoiler boundary">
          <p className="veil-title">The reader’s veil</p>
          <p className="veil-blurb">
            Characters, ties, and moments stay hidden until the chapter that introduces them.
          </p>
          <button
            type="button"
            className={`veil-option${spoiler.mode === 'follow' ? ' active' : ''}`}
            onClick={() => choose('follow')}
          >
            <strong>Follow my reading</strong>
            <span>moves with your bookmark — Ch. {readingChapter}</span>
          </button>
          <div className={`veil-option as-row${spoiler.mode === 'fixed' ? ' active' : ''}`}>
            <button type="button" onClick={() => choose('fixed')}>
              <strong>I’ve read through…</strong>
              <span>pin the veil to a chapter you know</span>
            </button>
            {spoiler.mode === 'fixed' && (
              <select
                aria-label="Chapter read through"
                value={spoiler.fixedChapter}
                onChange={(event) =>
                  setSpoiler({ mode: 'fixed', fixedChapter: Number(event.target.value) })
                }
              >
                {(toc.length > 0 ? toc : [...Array(117)].map((_, i) => ({ n: i + 1, title: '' }) as TocEntry)).map(
                  (chapter) => (
                    <option key={chapter.n} value={chapter.n}>
                      {chapter.n}. {chapter.title}
                    </option>
                  ),
                )}
              </select>
            )}
          </div>
          <button
            type="button"
            className={`veil-option${lifted ? ' active' : ''}`}
            onClick={() => choose('off')}
          >
            <strong>Lift the veil</strong>
            <span>the complete novel, spoilers and all</span>
          </button>
        </div>
      )}
    </div>
  )
}
