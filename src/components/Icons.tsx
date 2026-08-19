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
 * Counterclockwise, the way undo and restore always turn.
 *
 * The arc stops at twelve o'clock, where it is travelling straight left, and
 * runs on in a straight line into the head. Ending it further round leaves the
 * curve still heading downwards when it meets the chevron, and the head looks
 * knocked off its axis.
 */
export function RestoreIcon({ size = 16 }: { size?: number }) {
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
      {/*
        Upper arm, chevron point, straight run, then the long way round to the
        tail at nine o'clock — one stroke, so the point is a real mitre. Split
        into two paths and the straight run's cap juts out past it.
      */}
      <path d="M12 1.3 L7.2 6.1 L12 6.1 A8.2 8.2 0 1 1 3.8 14.3" />
      <path d="M7.2 6.1 L12 10.9" />
    </svg>
  )
}
