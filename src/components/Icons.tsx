/**
 * Drawn rather than typed. The font glyphs these replace (✎, ✓, ↺) aren't in
 * Barlow, so every platform fell through to whatever system font had them —
 * different weight, different angle, different size on each one. These are
 * stroked in currentColor, so they inherit hover and dimming for free, and
 * built from straight segments with square ends to match the theme.
 */

import type { Turn } from '../engine/types'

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

/** Points back the way you came. */
export function BackIcon({ size = 15 }: { size?: number }) {
  return (
    <svg
      className="icon"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2.5}
      aria-hidden="true"
      focusable="false"
    >
      <path d="M15 5 L8 12 L15 19" />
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
export function RestoreIcon({ size = 13 }: { size?: number }) {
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

/**
 * Which way round a lap is walked — clockwise, or mirrored for the other way.
 *
 * Drawn deliberately unlike RestoreIcon, which can sit in the same row and is
 * also a circular arrow: this one runs almost the whole way round and ends in a
 * solid head rather than a flat chevron, so the two don't read as the same mark
 * at a glance. The head is oversized on purpose — which way it points is the
 * entire message, and it has to survive being read mid-set from arm's length.
 *
 * The arc ends at twelve o'clock, travelling straight right, and the head
 * carries on in that direction from there.
 */
export function TurnIcon({ turn, size = 16 }: { turn: Turn; size?: number }) {
  return (
    <svg
      className="icon"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2.4}
      aria-hidden="true"
      focusable="false"
    >
      {/* Counter-clockwise is the exact mirror, so there's one drawing to keep
          right and no chance of the pair drifting apart. */}
      <g transform={turn === 'ccw' ? 'scale(-1 1) translate(-24 0)' : undefined}>
        <path d="M17.63 8.75 A6.5 6.5 0 1 1 12 5.5" />
        <path d="M12 2.5 L17.5 5.5 L12 8.5 Z" fill="currentColor" stroke="none" />
      </g>
    </svg>
  )
}
