// Share-by-link encoding and annotation export/import. No backend: the whole
// annotation travels inside the URL's `hl` query param.

import { isValidAnnotation, type Annotation } from '../store'

const QUOTE_MAX = 160
const NOTE_MAX = 1200

interface SharePayload {
  v: 1
  c: number // chapter
  p: number // paragraph
  s: number // start
  e: number // end
  q: string // quote (possibly truncated)
  n?: string // note (omitted when empty)
}

function toBase64Url(s: string): string {
  const bytes = new TextEncoder().encode(s)
  let bin = ''
  for (const b of bytes) bin += String.fromCharCode(b)
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

function fromBase64Url(s: string): string | null {
  try {
    const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/'))
    const bytes = Uint8Array.from(bin, (ch) => ch.charCodeAt(0))
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  } catch {
    return null
  }
}

export function encodeShare(a: Annotation): string {
  const payload: SharePayload = {
    v: 1,
    c: a.chapter,
    p: a.paragraph,
    s: a.start,
    e: a.end,
    q: a.quote.slice(0, QUOTE_MAX),
  }
  if (a.note) payload.n = a.note.slice(0, NOTE_MAX)
  return toBase64Url(JSON.stringify(payload))
}

/** Everything in a URL is untrusted: validate shape, ranges, and lengths.
 *  Any failure returns null and the reader silently ignores the param. */
export function decodeShare(param: string): SharePayload | null {
  if (param.length > 4096) return null
  const json = fromBase64Url(param)
  if (!json) return null
  try {
    const d = JSON.parse(json) as Partial<SharePayload>
    if (
      d?.v === 1 &&
      Number.isInteger(d.c) && Number(d.c) >= 1 && Number(d.c) <= 117 &&
      Number.isInteger(d.p) && Number(d.p) >= 0 &&
      Number.isInteger(d.s) && Number(d.s) >= 0 &&
      Number.isInteger(d.e) && Number(d.e) > Number(d.s) &&
      typeof d.q === 'string' && d.q.length > 0 &&
      (d.n === undefined || typeof d.n === 'string')
    ) {
      return {
        v: 1,
        c: d.c!, p: d.p!, s: d.s!, e: d.e!,
        q: d.q.slice(0, QUOTE_MAX),
        n: d.n?.slice(0, NOTE_MAX),
      }
    }
  } catch {
    // fall through
  }
  return null
}

export function buildShareUrl(a: Annotation): string {
  const base = `${location.origin}${location.pathname}`
  return `${base}#/read/${a.chapter}?hl=${encodeShare(a)}`
}

/** A decoded share payload widened to the Annotation shape the reader uses
 *  (transient — never persisted until "Save to my notes"). */
export function sharedToAnnotation(d: SharePayload): Annotation {
  return {
    id: 'shared',
    chapter: d.c,
    paragraph: d.p,
    start: d.s,
    end: d.e,
    quote: d.q,
    prefix: '',
    suffix: '',
    note: d.n ?? '',
    createdAt: 0,
    updatedAt: 0,
  }
}

// ── Export / import ─────────────────────────────────────────────────────────

export function exportAnnotations(annotations: Annotation[]): string {
  return JSON.stringify(
    { app: 'comc', kind: 'annotations', version: 1, annotations },
    null,
    2,
  )
}

export function parseImport(json: string): Annotation[] | null {
  try {
    const d = JSON.parse(json)
    if (d?.app !== 'comc' || d?.kind !== 'annotations' || !Array.isArray(d?.annotations)) {
      return null
    }
    return d.annotations.filter(isValidAnnotation)
  } catch {
    return null
  }
}
