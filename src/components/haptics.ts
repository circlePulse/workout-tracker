const touch = navigator.maxTouchPoints > 0

/**
 * A tap you can feel. An iPhone gives web pages no vibration, but it does tap
 * back when a finger lands on one of its own switches, so there an unseen switch
 * lies over the button and takes the tap for it. It has to be the finger itself:
 * iOS 26.5 stopped switches that a page flips from doing it.
 */
export const feltBySwitch =
  touch &&
  typeof HTMLInputElement !== 'undefined' &&
  'switch' in HTMLInputElement.prototype &&
  !('vibrate' in navigator)

/** Everywhere else that can vibrate. Does nothing on an iPhone or a computer. */
export function buzz() {
  if (touch) navigator.vibrate?.(12)
}
