import { useEffect, useRef, useState } from 'react'
import type { Annotation } from '../store'
import { buildShareUrl } from '../lib/share'

interface Props {
  annotation: Annotation
  /** Shared-link view: read-only, offer save/dismiss instead of edit/delete. */
  shared?: boolean
  /** The highlight could not be re-anchored to the current text. */
  orphaned?: boolean
  autoFocusNote?: boolean
  onNoteChange?: (note: string) => void
  onDelete?: () => void
  onSaveShared?: () => void
  onClose: () => void
}

export default function AnnotationPanel({
  annotation,
  shared,
  orphaned,
  autoFocusNote,
  onNoteChange,
  onDelete,
  onSaveShared,
  onClose,
}: Props) {
  const [copied, setCopied] = useState(false)
  const noteRef = useRef<HTMLTextAreaElement>(null)

  useEffect(() => {
    if (autoFocusNote) noteRef.current?.focus()
  }, [autoFocusNote])

  const share = async () => {
    try {
      await navigator.clipboard.writeText(buildShareUrl(annotation))
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1600)
    } catch {
      // clipboard unavailable (permissions) — show the URL for manual copy
      window.prompt('Copy this link:', buildShareUrl(annotation))
    }
  }

  return (
    <aside className="entity-card note-panel" aria-live="polite">
      <button className="entity-close" type="button" onClick={onClose} aria-label="Close note">
        ×
      </button>
      <p className="kicker">{shared ? 'Shared marginalia' : 'Marginalia'}</p>
      <p className="note-place">
        Chapter {annotation.chapter} · ¶ {annotation.paragraph + 1}
      </p>
      <blockquote className="note-quote">“{annotation.quote}”</blockquote>

      {orphaned && (
        <p className="orphan-notice">
          The text has changed since this note was made — the highlight can’t be
          placed exactly, but your note is safe.
        </p>
      )}

      {shared ? (
        <>
          {annotation.note && <p className="note-shared-text">{annotation.note}</p>}
          <div className="note-actions">
            <button type="button" className="note-btn primary" onClick={onSaveShared}>
              Save to my notes
            </button>
            <button type="button" className="note-btn" onClick={onClose}>
              Dismiss
            </button>
          </div>
        </>
      ) : (
        <>
          <textarea
            ref={noteRef}
            className="note-editor"
            placeholder="Write a note (optional)…"
            defaultValue={annotation.note}
            rows={4}
            onChange={(e) => onNoteChange?.(e.target.value)}
          />
          <div className="note-actions">
            <button type="button" className="note-btn" onClick={share}>
              {copied ? 'Copied ✓' : 'Share link'}
            </button>
            <button type="button" className="note-btn danger" onClick={onDelete}>
              Delete
            </button>
          </div>
        </>
      )}
    </aside>
  )
}
