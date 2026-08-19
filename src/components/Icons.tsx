/**
 * Drawn rather than typed. The font glyphs these replace (✎, ✓, ↺) aren't in
 * Barlow, so every platform fell through to whatever system font had them —
 * different weight, different angle, different size on each one. These are
 * stroked in currentColor, so they inherit hover and dimming for free, and
 * built from straight segments with square ends to match the theme.
 */

/** Tip at the bottom left, the way every edit pencil points. */
export function PencilIcon({ size = 15 }: { size?: number }) {
  return (
    <svg
      className="icon"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      aria-hidden="true"
      focusable="false"
    >
      <path d="M3 21 L4 16 L16 4 L20 8 L8 20 Z" />
      {/* The collar between the sharpened tip and the body. */}
      <path d="M4 16 L8 20" />
    </svg>
  )
}

export function CheckIcon({ size = 13 }: { size?: number }) {
  return (
    <svg
      className="icon"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={3}
      aria-hidden="true"
      focusable="false"
    >
      <path d="M4 12.5 L9.5 18 L20 6" />
    </svg>
  )
}

/**
 * Counterclockwise, the way undo and restore always turn. The head is an open
 * right angle rather than a filled triangle, so it is built from the same
 * strokes as everything else here.
 */
export function RestoreIcon({ size = 15 }: { size?: number }) {
  return (
    <svg
      className="icon"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2.2}
      aria-hidden="true"
      focusable="false"
    >
      {/* Nearly closed, opening at the top left where the head sits. */}
      <path d="M4.6 14.6 A8 8 0 1 0 6.6 6.6" />
      {/*
        A square bracket rather than a diagonal chevron. Rasterised at the size
        this actually renders, a chevron's diagonals blur into the ring and the
        whole thing reads as a spiral; two axis-aligned strokes stay crisp and
        keep it reading as an arrow.
      */}
      <path d="M3 4.5 L3 10.5 L9 10.5" />
    </svg>
  )
}
