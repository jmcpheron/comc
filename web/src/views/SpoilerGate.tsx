import { useState, type ReactNode } from 'react'

interface SpoilerGateProps {
  /** What the reader risks by looking — e.g. "Reveal whole-book portrait". */
  hint: string
  children: ReactNode
}

/** Blur-with-explicit-reveal wrapper for prose that draws on the entire novel
 * (entity descriptions, community summaries). Reveal state is deliberately
 * per-mount: closing the card re-arms the veil. */
export default function SpoilerGate({ hint, children }: SpoilerGateProps) {
  const [revealed, setRevealed] = useState(false)
  if (revealed) return <>{children}</>
  return (
    <div className="spoiler-gate">
      <div className="spoiler-gate-veiled" aria-hidden="true" inert>
        {children}
      </div>
      <button type="button" className="spoiler-reveal" onClick={() => setRevealed(true)}>
        {hint} <small>may spoil</small>
      </button>
    </div>
  )
}
