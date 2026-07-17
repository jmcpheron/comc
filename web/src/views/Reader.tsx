import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { imageUrl, loadChapter, loadImageDescriptions, loadImageHotspots, loadMentions, loadToc } from '../lib/data'
import { useApp } from '../store'
import type { Chapter, ImageDescriptions, ImageHotspot, ImageHotspots, Mention, TocEntry } from '../types'
import TocDrawer from './TocDrawer'

interface EngravingProps {
  id: string
  caption?: string
  hotspots: ImageHotspot[]
  onOpenEntity: (entityId: string) => void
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
        {exploring && hotspots.map((hotspot, index) => (
          <span className="image-hotspot-region" key={hotspot.id}>
            <span
              className={`image-hotspot-box${activeId === hotspot.id ? ' active' : ''}`}
              style={{
                left: `${hotspot.box.x * 100}%`,
                top: `${hotspot.box.y * 100}%`,
                width: `${hotspot.box.width * 100}%`,
                height: `${hotspot.box.height * 100}%`,
              }}
              aria-hidden="true"
            />
            <button
              className={`image-hotspot${activeId === hotspot.id ? ' active' : ''}`}
              type="button"
              style={{
                left: `${(hotspot.box.x + hotspot.box.width / 2) * 100}%`,
                top: `${(hotspot.box.y + hotspot.box.height / 2) * 100}%`,
              }}
              onClick={() => setActiveId(hotspot.id)}
              aria-label={`${index + 1}. ${hotspot.label}`}
              aria-pressed={activeId === hotspot.id}
            >
              {index + 1}
            </button>
          </span>
        ))}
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
          {exploring ? 'Close illustration guide' : `Explore ${hotspots.length} details`}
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
    const requested = Number(paragraphParam)
    const hasRequested = paragraphParam !== null && Number.isInteger(requested) && requested >= 0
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
  }, [chapter, n, paragraphParam, setReadingPlace])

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
    return chapter.paragraphs.map((html, i) => {
      const ms = byPara.get(i)
      return ms ? decorate(html, ms) : html
    })
  }, [chapter, mentions])

  const onProseClick = (e: React.MouseEvent) => {
    const mark = (e.target as HTMLElement).closest('mark.mention')
    const eid = mark?.getAttribute('data-eid')
    if (eid) {
      const paragraph = Number(mark?.closest<HTMLElement>('[data-reader-paragraph]')?.dataset.paragraph ?? currentParagraph)
      setReadingPlace(n, paragraph)
      selectEntity(eid)
      navigate('/graph')
    }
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
            {decorated.map((html, i) => (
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
                <p dangerouslySetInnerHTML={{ __html: html }} />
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
