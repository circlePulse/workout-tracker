/**
 * Drawn rather than typed. The font glyphs these replace (✎, ✓) aren't in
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
