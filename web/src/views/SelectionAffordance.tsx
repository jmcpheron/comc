interface Props {
  rect: { left: number; top: number }
  onCreate: () => void
}

/** Small floating "highlight this" button anchored near the live selection. */
export default function SelectionAffordance({ rect, onCreate }: Props) {
  return (
    <button
      className="annotate-affordance"
      style={{ left: rect.left, top: rect.top }}
      // preventDefault so the click doesn't collapse the selection first
      onMouseDown={(e) => e.preventDefault()}
      onClick={onCreate}
    >
      ✎ Highlight
    </button>
  )
}
