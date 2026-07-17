import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { imageUrl, loadChapter, loadImageDescriptions, loadImageHotspots, loadMentions, loadToc } from '../lib/data'
import { useApp, type Annotation } from '../store'
import type { Chapter, ImageDescriptions, ImageHotspot, ImageHotspots, Mention, TocEntry } from '../types'
import TocDrawer from './TocDrawer'
import AnnotationPanel from './AnnotationPanel'
import SelectionAffordance from './SelectionAffordance'
import {
  anchorFromSelection,
  caretOffsetFromPoint,
  paragraphElement,
  rangeFor,
  supportsHighlights,
  textRange,
  type Anchor,
} from '../lib/annotate'
import { decodeShare, sharedToAnnotation } from '../lib/share'

interface EngravingProps {
  id: string
  caption?: string
  hotspots: ImageHotspot[]
  onOpenEntity: (entityId: string) => void
}

function hotspotAnchor(hotspot: ImageHotspot): [number, number] {
  if (hotspot.anchor) return hotspot.anchor
  if (hotspot.outline?.length) {
    const total = hotspot.outline.reduce(
      ([x, y], point) => [x + point[0], y + point[1]],
      [0, 0],
    )
    return [total[0] / hotspot.outline.length, total[1] / hotspot.outline.length]
  }
  if (hotspot.box) {
    return [hotspot.box.x + hotspot.box.width / 2, hotspot.box.y + hotspot.box.height / 2]
  }
  return [0.5, 0.5]
}

function Engraving({ id, caption, hotspots, onOpenEntity }: EngravingProps) {
  const [exploring, setExploring] = useState(false)
  const [activeId, setActiveId] = useState<string | null>(null)
  const active = hotspots.find((hotspot) => hotspot.id === activeId) ?? null

  const toggleExploring = () => {
    setExploring((open) => {
      if (open) setActiveId(null)
      return !open
    })
  }

  return (
    <figure className="engraving">
      <div className={`engraving-image-wrap${exploring ? ' exploring' : ''}`}>
        <img src={imageUrl(id)} loading="lazy" alt={caption ?? 'Engraving'} />
        {exploring && (
          <>
            <svg
              className="image-hotspot-overlay"
              viewBox="0 0 1000 1000"
              preserveAspectRatio="none"
              aria-hidden="true"
            >
              {hotspots.map((hotspot) => hotspot.outline && (
                <polygon
                  className={`image-hotspot-outline${activeId === hotspot.id ? ' active' : ''}`}
                  key={hotspot.id}
                  points={hotspot.outline.map(([x, y]) => `${x * 1000},${y * 1000}`).join(' ')}
                  vectorEffect="non-scaling-stroke"
                />
              ))}
            </svg>
            <span className="image-hotspot-controls">
              {hotspots.map((hotspot, index) => {
                const [x, y] = hotspotAnchor(hotspot)
                return (
                  <button
                    className={`image-hotspot${activeId === hotspot.id ? ' active' : ''}`}
                    key={hotspot.id}
                    type="button"
                    style={{ left: `${x * 100}%`, top: `${y * 100}%` }}
                    onClick={() => setActiveId(hotspot.id)}
                    aria-label={`${index + 1}. ${hotspot.label}`}
                    aria-pressed={activeId === hotspot.id}
                  >
                    {index + 1}
                  </button>
                )
              })}
            </span>
          </>
        )}
      </div>
      {caption && <figcaption>{caption}</figcaption>}
      {hotspots.length > 0 && (
        <button
          className={`engraving-explore${exploring ? ' active' : ''}`}
          type="button"
          onClick={toggleExploring}
          aria-expanded={exploring}
        >
          <span aria-hidden="true">⌖</span>
          {exploring
            ? 'Close illustration guide'
            : `Explore ${hotspots.length} ${hotspots.length === 1 ? 'detail' : 'details'}`}
        </button>
      )}
      {exploring && active && (
        <aside className="hotspot-card" aria-live="polite">
          <p className="kicker">{active.kind}</p>
          <h4>{active.label}</h4>
          <p>{active.description}</p>
          {active.entityId && (
            <button type="button" onClick={() => onOpenEntity(active.entityId!)}>
              Trace in the graph <span aria-hidden="true">→</span>
            </button>
          )}
        </aside>
      )}
    </figure>
  )
}

/** Insert <mark> elements at mention offsets (right-to-left keeps offsets valid). */
function decorate(html: string, mentions: Mention[]): string {
  let out = html
  for (const m of [...mentions].sort((a, b) => b.start - a.start)) {
    out =
      out.slice(0, m.start) +
      `<mark class="mention" data-eid="${m.entityId}">` +
      out.slice(m.start, m.end) +
      '</mark>' +
      out.slice(m.end)
  }
  return out
}

function textExcerpt(html: string): string {
  const element = document.createElement('div')
  element.innerHTML = html
  const text = (element.textContent ?? '').replace(/\s+/g, ' ').trim()
  return text.length > 96 ? `${text.slice(0, 93).trimEnd()}…` : text
}

export default function Reader() {
  const { n: nParam } = useParams()
  const n = Number(nParam)
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const paragraphParam = searchParams.get('p')
  const setReadingPlace = useApp((s) => s.setReadingPlace)
  const bookmarks = useApp((s) => s.bookmarks)
  const toggleBookmark = useApp((s) => s.toggleBookmark)
  const removeBookmark = useApp((s) => s.removeBookmark)
  const annotations = useApp((s) => s.annotations)
  const addAnnotation = useApp((s) => s.addAnnotation)
  const updateAnnotationNote = useApp((s) => s.updateAnnotationNote)
  const removeAnnotation = useApp((s) => s.removeAnnotation)

  const [chapter, setChapter] = useState<Chapter | null>(null)
  const [mentions, setMentions] = useState<Mention[]>([])
  const [descriptions, setDescriptions] = useState<ImageDescriptions>({})
  const [imageHotspots, setImageHotspots] = useState<ImageHotspots>({})
  const [toc, setToc] = useState<TocEntry[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [drawerOpen, setDrawerOpen] = useState(false)
  const [currentParagraph, setCurrentParagraph] = useState(0)
  const restoringRef = useRef(false)
  const drawerOpenRef = useRef(false)
  const selectEntity = useApp((s) => s.selectEntity)

  // ── Annotations ──
  const [pending, setPending] = useState<Anchor | null>(null)
  const [affordanceRect, setAffordanceRect] = useState<{ left: number; top: number } | null>(null)
  const [activeId, setActiveId] = useState<string | null>(null)
  const [autoFocusNote, setAutoFocusNote] = useState(false)
  const [orphanedIds, setOrphanedIds] = useState<ReadonlySet<string>>(new Set())
  const [sharedDismissed, setSharedDismissed] = useState(false)
  const [, setSearchParams] = useSearchParams()

  const chapterAnnotations = useMemo(
    () => annotations.filter((a) => a.chapter === n),
    [annotations, n],
  )
  const sharedAnnotation = useMemo(() => {
    const hl = searchParams.get('hl')
    if (!hl || sharedDismissed) return null
    const decoded = decodeShare(hl)
    return decoded && decoded.c === n ? sharedToAnnotation(decoded) : null
  }, [searchParams, n, sharedDismissed])

  useEffect(() => {
    loadToc().then(setToc).catch(console.error)
    loadImageDescriptions().then(setDescriptions)
    loadImageHotspots().then(setImageHotspots)
  }, [])

  useEffect(() => {
    if (!Number.isInteger(n) || n < 1 || n > 117) {
      setError('No such chapter.')
      return
    }
    setError(null)
    setChapter(null)
    setMentions([])
    let cancelled = false
    Promise.all([loadChapter(n), loadMentions(n)])
      .then(([ch, men]) => {
        if (cancelled) return
        setChapter(ch)
        setMentions(men.mentions)
      })
      .catch(() => !cancelled && setError('Could not load this chapter.'))
    return () => {
      cancelled = true
    }
  }, [n])

  // Restore a bookmark/query target, or the locally saved position when resuming.
  useEffect(() => {
    if (!chapter) return
    // a shared highlight (no explicit ?p=) scrolls to its paragraph
    const sharedTarget = paragraphParam === null ? sharedAnnotation?.paragraph : undefined
    const requested = sharedTarget ?? Number(paragraphParam)
    const hasRequested =
      sharedTarget !== undefined ||
      (paragraphParam !== null && Number.isInteger(requested) && requested >= 0)
    const saved = useApp.getState().readingPlace
    const target = Math.min(
      hasRequested ? requested : saved.chapter === n ? saved.paragraph : 0,
      Math.max(chapter.paragraphs.length - 1, 0),
    )
    setCurrentParagraph(target)
    setReadingPlace(n, target)
    restoringRef.current = true

    const restoreScroll = () => {
      const paragraph = document.getElementById(`paragraph-${target}`)
      if (target === 0 && !hasRequested) window.scrollTo({ top: 0 })
      else paragraph?.scrollIntoView({ block: 'start' })
    }
    const frame = requestAnimationFrame(restoreScroll)
    // Web fonts and lazy engravings can change the page height just after render.
    // A settled pass keeps the requested paragraph anchored after that reflow.
    const timer = window.setTimeout(() => {
      restoreScroll()
      window.setTimeout(() => {
        restoringRef.current = false
      }, 120)
    }, 320)
    return () => {
      cancelAnimationFrame(frame)
      window.clearTimeout(timer)
    }
  }, [chapter, n, paragraphParam, setReadingPlace, sharedAnnotation])

  // Record the paragraph nearest the upper reading zone as the reader scrolls.
  useEffect(() => {
    if (!chapter || drawerOpen) return
    let frame = 0
    const updatePosition = () => {
      frame = 0
      if (restoringRef.current || drawerOpenRef.current) return
      const paragraphs = [...document.querySelectorAll<HTMLElement>('[data-reader-paragraph]')]
      const readingLine = Math.min(window.innerHeight * 0.32, 240)
      let visible = 0
      for (const paragraph of paragraphs) {
        if (paragraph.getBoundingClientRect().top <= readingLine) visible = Number(paragraph.dataset.paragraph)
        else break
      }
      setCurrentParagraph((current) => (current === visible ? current : visible))
      setReadingPlace(n, visible)
    }
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(updatePosition)
    }
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => {
      window.removeEventListener('scroll', onScroll)
      if (frame) cancelAnimationFrame(frame)
    }
  }, [chapter, drawerOpen, n, setReadingPlace])

  // ← / → keyboard chapter navigation
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || /INPUT|TEXTAREA|SELECT/.test((e.target as HTMLElement).tagName)) return
      if (e.key === 'ArrowLeft' && n > 1) navigate(`/read/${n - 1}`)
      if (e.key === 'ArrowRight' && n < 117) navigate(`/read/${n + 1}`)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [n, navigate])

  // Track live text selections in the prose → pending anchor + affordance.
  useEffect(() => {
    if (!chapter) return
    let frame = 0
    const evaluate = () => {
      frame = 0
      const sel = window.getSelection()
      const anchor = sel && anchorFromSelection(sel, n)
      if (anchor && sel) {
        const rects = sel.getRangeAt(0).getClientRects()
        const last = rects[rects.length - 1]
        if (last) {
          setPending(anchor)
          setAffordanceRect({
            left: Math.min(Math.max(last.right + 8, 12), window.innerWidth - 130),
            top: Math.max(last.top - 8, 60),
          })
          return
        }
      }
      setPending(null)
      setAffordanceRect(null)
    }
    const onChange = () => {
      if (!frame) frame = requestAnimationFrame(evaluate)
    }
    document.addEventListener('selectionchange', onChange)
    return () => {
      document.removeEventListener('selectionchange', onChange)
      if (frame) cancelAnimationFrame(frame)
      setPending(null)
      setAffordanceRect(null)
    }
  }, [chapter, n])

  // Escape: dismiss the affordance, then the panel.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      if (pending) {
        window.getSelection()?.removeAllRanges()
        setPending(null)
        setAffordanceRect(null)
      } else if (activeId) {
        setActiveId(null)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [pending, activeId])

  const prev = useMemo(() => toc?.find((e) => e.n === n - 1), [toc, n])
  const next = useMemo(() => toc?.find((e) => e.n === n + 1), [toc, n])

  const decorated = useMemo(() => {
    if (!chapter) return []
    const byPara = new Map<number, Mention[]>()
    for (const m of mentions) {
      const list = byPara.get(m.para) ?? []
      list.push(m)
      byPara.set(m.para, list)
    }
    // Stable {__html} object identities matter: React 19 diffs
    // dangerouslySetInnerHTML by object identity and re-sets innerHTML when it
    // changes — inline objects would rewrite every paragraph's DOM on every
    // render, destroying live selections and Highlight ranges.
    return chapter.paragraphs.map((html, i) => {
      const ms = byPara.get(i)
      return { __html: ms ? decorate(html, ms) : html }
    })
  }, [chapter, mentions])

  // Paint annotations with the CSS Custom Highlight API. Depends on
  // `decorated`: when mentions arrive the <p> innerHTML is rewritten, which
  // destroys the text nodes existing Ranges point at — this rebuilds them.
  useEffect(() => {
    if (!chapter || !supportsHighlights()) return
    const own = new Highlight()
    const active = new Highlight()
    active.priority = 1
    const orphans = new Set<string>()
    for (const a of chapterAnnotations) {
      const r = rangeFor(a)
      if (!r) {
        orphans.add(a.id)
        continue
      }
      ;(a.id === activeId ? active : own).add(r)
    }
    const shared = new Highlight()
    if (sharedAnnotation) {
      const p = paragraphElement(sharedAnnotation.paragraph)
      const text = p?.textContent ?? ''
      // shared quotes may be truncated → verify by prefix, else re-find
      let range: Range | null = null
      if (p && text.slice(sharedAnnotation.start, sharedAnnotation.end).startsWith(sharedAnnotation.quote.slice(0, 40))) {
        range = textRange(p, sharedAnnotation.start, sharedAnnotation.end)
      } else if (p) {
        const at = text.indexOf(sharedAnnotation.quote)
        if (at !== -1) range = textRange(p, at, at + sharedAnnotation.quote.length)
      }
      if (range) shared.add(range)
    }
    const pendingHl = new Highlight()
    if (pending) {
      const p = paragraphElement(pending.paragraph)
      const r = p && textRange(p, pending.start, pending.end)
      if (r) pendingHl.add(r)
    }
    setOrphanedIds((prev) =>
      prev.size === orphans.size && [...orphans].every((id) => prev.has(id)) ? prev : orphans,
    )
    CSS.highlights.set('annotation', own)
    CSS.highlights.set('annotation-active', active)
    CSS.highlights.set('annotation-shared', shared)
    CSS.highlights.set('annotation-pending', pendingHl)
    return () => {
      for (const key of ['annotation', 'annotation-active', 'annotation-shared', 'annotation-pending']) {
        CSS.highlights.delete(key)
      }
    }
  }, [chapter, decorated, chapterAnnotations, activeId, sharedAnnotation, pending])

  const onProseClick = (e: React.MouseEvent) => {
    // a drag-selection that ends on a mention must not navigate away
    if (!window.getSelection()?.isCollapsed) return
    const mark = (e.target as HTMLElement).closest('mark.mention')
    const eid = mark?.getAttribute('data-eid')
    if (eid) {
      const paragraph = Number(mark?.closest<HTMLElement>('[data-reader-paragraph]')?.dataset.paragraph ?? currentParagraph)
      setReadingPlace(n, paragraph)
      selectEntity(eid)
      navigate('/graph')
      return
    }
    // hit-test annotation highlights (no DOM elements to click — resolve by caret)
    const wrapper = (e.target as HTMLElement).closest<HTMLElement>('[data-reader-paragraph]')
    const para = Number(wrapper?.dataset.paragraph)
    if (!Number.isInteger(para)) return
    const paraP = paragraphElement(para)
    if (!paraP) return
    const offset = caretOffsetFromPoint(paraP, e.clientX, e.clientY)
    if (offset === null) return
    const hit = chapterAnnotations
      .filter((a) => a.paragraph === para && a.start <= offset && offset < a.end)
      .sort((a, b) => a.end - a.start - (b.end - b.start))[0] // smallest wins
    if (hit) {
      setActiveId(hit.id)
      setAutoFocusNote(false)
    }
  }

  const createAnnotation = () => {
    if (!pending) return
    const id = addAnnotation({ ...pending, note: '' })
    window.getSelection()?.removeAllRanges()
    setPending(null)
    setAffordanceRect(null)
    setActiveId(id)
    setAutoFocusNote(true)
  }

  const saveSharedAnnotation = () => {
    if (!sharedAnnotation) return
    // re-slice the full quote from the live text when possible (shared quotes
    // may be truncated for the URL)
    const p = paragraphElement(sharedAnnotation.paragraph)
    const text = p?.textContent ?? ''
    const exact = text.slice(sharedAnnotation.start, sharedAnnotation.end)
    const quote = exact.startsWith(sharedAnnotation.quote.slice(0, 40)) ? exact : sharedAnnotation.quote
    const id = addAnnotation({
      chapter: sharedAnnotation.chapter,
      paragraph: sharedAnnotation.paragraph,
      start: sharedAnnotation.start,
      end: sharedAnnotation.end,
      quote,
      prefix: text.slice(Math.max(0, sharedAnnotation.start - 16), sharedAnnotation.start),
      suffix: text.slice(sharedAnnotation.end, sharedAnnotation.end + 16),
      note: sharedAnnotation.note,
    })
    setSearchParams((params) => {
      params.delete('hl')
      return params
    }, { replace: true })
    setActiveId(id)
  }

  const bookmarkCurrentPlace = () => {
    if (!chapter) return
    toggleBookmark({
      chapter: n,
      paragraph: currentParagraph,
      chapterTitle: chapter.title,
      excerpt: textExcerpt(chapter.paragraphs[currentParagraph] ?? ''),
    })
  }

  const openImageEntity = (entityId: string, paragraph: number) => {
    setReadingPlace(n, Math.max(paragraph, 0))
    selectEntity(entityId)
    navigate('/graph')
  }

  const openDrawer = () => {
    drawerOpenRef.current = true
    setDrawerOpen(true)
  }

  const closeDrawer = () => {
    setDrawerOpen(false)
    requestAnimationFrame(() => {
      drawerOpenRef.current = false
    })
  }

  // Drawer deep-link: /read/:n?p=..&note=<id> opens the panel on that note.
  const noteParam = searchParams.get('note')
  useEffect(() => {
    if (!chapter || !noteParam) return
    if (chapterAnnotations.some((a) => a.id === noteParam)) {
      setActiveId(noteParam)
      setAutoFocusNote(false)
    }
  }, [chapter, noteParam, chapterAnnotations])

  const annotatedParagraphs = useMemo(() => {
    const map = new Map<number, Annotation[]>()
    for (const a of chapterAnnotations) {
      const list = map.get(a.paragraph) ?? []
      list.push(a)
      map.set(a.paragraph, list)
    }
    return map
  }, [chapterAnnotations])

  const activeAnnotation = useMemo(
    () => chapterAnnotations.find((a) => a.id === activeId) ?? null,
    [chapterAnnotations, activeId],
  )

  const bookmarkedParagraphs = useMemo(
    () => new Set(bookmarks.filter((bookmark) => bookmark.chapter === n).map((bookmark) => bookmark.paragraph)),
    [bookmarks, n],
  )
  const currentIsBookmarked = bookmarkedParagraphs.has(currentParagraph)
  const progress = chapter ? Math.round(((currentParagraph + 1) / chapter.paragraphs.length) * 100) : 0

  if (error) return <main className="load-error">{error}</main>

  return (
    <main className="reader">
      <div className="reader-toolbar">
        <button className="drawer-btn" type="button" onClick={openDrawer}>
          <span aria-hidden="true">☰</span> Contents
          {bookmarks.length > 0 && <span className="bookmark-count">{bookmarks.length}</span>}
        </button>
        <div className="reading-progress" aria-label={`${progress}% through this chapter`}>
          <span>{chapter?.volume}</span>
          {chapter && <strong>{progress}% · ¶ {currentParagraph + 1}</strong>}
        </div>
        <button
          className={`bookmark-btn${currentIsBookmarked ? ' active' : ''}`}
          type="button"
          onClick={bookmarkCurrentPlace}
          disabled={!chapter}
          aria-pressed={currentIsBookmarked}
          title={currentIsBookmarked ? 'Remove bookmark here' : 'Bookmark this place'}
        >
          <span aria-hidden="true">{currentIsBookmarked ? '◆' : '◇'}</span>
          <span className="bookmark-label">{currentIsBookmarked ? 'Saved' : 'Bookmark'}</span>
        </button>
      </div>

      {!chapter && <p className="loading">Setting the type…</p>}

      {chapter && (
        <>
          <header className="chapter-head">
            <p className="kicker">Chapter {chapter.n}</p>
            <h1>{chapter.title}</h1>
            <hr className="rule" />
          </header>

          {sharedAnnotation && (
            <div className="shared-banner">
              <p>
                Someone shared a highlighted passage with you
                {sharedAnnotation.note ? ' — with a note' : ''}.
              </p>
              <div>
                <button type="button" className="note-btn primary" onClick={saveSharedAnnotation}>
                  Save to my notes
                </button>
                <button type="button" className="note-btn" onClick={() => setSharedDismissed(true)}>
                  Dismiss
                </button>
              </div>
            </div>
          )}

          <section className="prose" onClick={onProseClick}>
            {chapter.figures
              .filter((f) => f.afterPara < 0)
              .map((f) => (
                <Engraving
                  key={f.id}
                  id={f.id}
                  caption={descriptions[f.id]}
                  hotspots={imageHotspots[f.id] ?? []}
                  onOpenEntity={(entityId) => openImageEntity(entityId, 0)}
                />
              ))}
            {decorated.map((htmlProp, i) => (
              // Paragraph HTML is generated by our own pipeline from the
              // Gutenberg source and restricted to <i>/<b>/<br>/<mark> tags.
              <div
                key={i}
                id={`paragraph-${i}`}
                data-reader-paragraph
                data-paragraph={i}
                className={bookmarkedParagraphs.has(i) ? 'bookmarked-paragraph' : undefined}
              >
                {bookmarkedParagraphs.has(i) && <span className="bookmark-marker" aria-label="Bookmarked paragraph">◆</span>}
                {annotatedParagraphs.has(i) && (
                  <button
                    type="button"
                    className="annotation-marker"
                    aria-label="Open notes for this paragraph"
                    title="Notes here"
                    onClick={() => {
                      setActiveId(annotatedParagraphs.get(i)![0].id)
                      setAutoFocusNote(false)
                    }}
                  >
                    ✎
                  </button>
                )}
                <p dangerouslySetInnerHTML={htmlProp} />
                {chapter.figures
                  .filter((f) => f.afterPara === i)
                  .map((f) => (
                    <Engraving
                      key={f.id}
                      id={f.id}
                      caption={descriptions[f.id]}
                      hotspots={imageHotspots[f.id] ?? []}
                      onOpenEntity={(entityId) => openImageEntity(entityId, i)}
                    />
                  ))}
              </div>
            ))}
          </section>

          <div className="endmark">❦</div>

          <nav className="pager">
            {prev ? (
              <Link to={`/read/${prev.n}`}>
                <span className="dir">← Previous</span>
                {prev.n}. {prev.title}
              </Link>
            ) : (
              <span />
            )}
            {next ? (
              <Link to={`/read/${next.n}`} style={{ textAlign: 'right' }}>
                <span className="dir">Next →</span>
                {next.n}. {next.title}
              </Link>
            ) : (
              <span />
            )}
          </nav>
        </>
      )}

      {pending && affordanceRect && (
        <SelectionAffordance rect={affordanceRect} onCreate={createAnnotation} />
      )}

      {activeAnnotation && (
        <AnnotationPanel
          annotation={activeAnnotation}
          orphaned={orphanedIds.has(activeAnnotation.id)}
          autoFocusNote={autoFocusNote}
          onNoteChange={(note) => updateAnnotationNote(activeAnnotation.id, note)}
          onDelete={() => {
            removeAnnotation(activeAnnotation.id)
            setActiveId(null)
          }}
          onClose={() => setActiveId(null)}
        />
      )}

      {!activeAnnotation && sharedAnnotation && !drawerOpen && (
        <AnnotationPanel
          annotation={sharedAnnotation}
          shared
          onSaveShared={saveSharedAnnotation}
          onClose={() => setSharedDismissed(true)}
        />
      )}

      {drawerOpen && toc && (
        <TocDrawer
          toc={toc}
          current={n}
          bookmarks={bookmarks}
          onRemoveBookmark={removeBookmark}
          onClose={closeDrawer}
        />
      )}
    </main>
  )
}
