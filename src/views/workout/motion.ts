import { useLayoutEffect, useRef, type RefObject } from 'react'

/**
 * What moves when a set is logged: a tick is drawn over it and drops into its
 * dot, the white light slides to the next lift, and new plates go on the bar.
 * The tick says the set counted, and the light says where to go.
 *
 * The screen is already up to date when any of this starts. Each update is
 * compared with the one before it, and what changed is played over the top, so
 * nothing here can hold up a tap or lose one. It is timed as one piece, which is
 * why it's all here and not spread over the components it moves.
 */

const OUT = 'cubic-bezier(.2,.8,.2,1)'
const SPRING = 'cubic-bezier(.3,1.7,.5,1)'

/** Milliseconds. The light leaves as the tick does, and the numbers return behind it. */
const DRAW = 130
const DROP_AT = 170
const DROP = 200
const LAND = DROP_AT + DROP - 40
const LIGHT = 280
const BACK = 270
const NEXT_AT = 300

const still = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

function run(el: Element | null | undefined, frames: Keyframe[], duration: number, options: KeyframeAnimationOptions = {}) {
  // Not in the test browser, nor some old ones, and nothing depends on it.
  return el?.animate?.(frames, { duration, easing: OUT, fill: 'backwards', ...options })
}

/** For something that is only on the page while it moves. */
function passing(el: Element, frames: Keyframe[], duration: number, options: KeyframeAnimationOptions = {}) {
  const gone = () => el.remove()
  const playing = run(el, frames, duration, { fill: 'both', ...options })
  if (playing) playing.finished.then(gone, gone)
  else gone()
}

const one = <T extends Element = HTMLElement>(q: string, within: ParentNode) => within.querySelector<T>(q)
const all = <T extends Element = HTMLElement>(q: string, within: ParentNode) => [...within.querySelectorAll<T>(q)]

function made(className: string): HTMLElement {
  const el = document.createElement('div')
  el.className = className
  el.setAttribute('aria-hidden', 'true')
  return el
}

const pop = (el: Element | null | undefined, delay = 0) =>
  run(el, [{ transform: 'scale(0)' }, { transform: 'none' }], 340, { delay, easing: SPRING })

/* ---------- the phone ---------- */

const HALVES = '.wk-halves:not(.wk-leaving)'

interface HalfLook {
  name: string
  numbers: string
  load: string
  done: number
  lit: boolean
}

interface PhoneLook {
  halves: HalfLook[]
  /** Which of the day's names is lit, or past the end when there's nothing left. */
  place: number
}

function phoneLook(root: Element): PhoneLook {
  const place = all('.wk-strip button', root).findIndex((b) => b.classList.contains('on'))
  return {
    halves: all(`${HALVES} > .wk-half`, root).map((half) => ({
      name: one('h3', half)?.textContent ?? '',
      numbers: one('.wk-num', half)?.textContent ?? '',
      load: one('.wk-mid svg', half)?.getAttribute('aria-label') ?? '',
      done: all('.wk-pips .on', half).length,
      lit: half.classList.contains('lit'),
    })),
    place: place < 0 ? Infinity : place,
  }
}

function drawTick(half: HTMLElement, dot: Element | undefined) {
  const box = half.getBoundingClientRect()
  const size = Math.min(box.width * 0.42, box.height * 0.5)
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  svg.setAttribute('viewBox', '0 0 24 24')
  svg.setAttribute('class', 'wk-bigtick')
  svg.setAttribute('aria-hidden', 'true')
  svg.style.cssText = `width:${size}px;height:${size}px;left:${(box.width - size) / 2}px;top:${(box.height - size) / 2}px`
  const line = document.createElementNS('http://www.w3.org/2000/svg', 'path')
  line.setAttribute('pathLength', '1')
  line.setAttribute('d', 'M4 12.5l5.5 5.5L20 6')
  svg.append(line)
  half.append(svg)
  run(line, [{ strokeDasharray: 1, strokeDashoffset: 1 }, { strokeDasharray: 1, strokeDashoffset: 0 }], DRAW, { easing: 'ease-out' })
  const d = dot?.getBoundingClientRect()
  const there = d
    ? `translate(${d.x + d.width / 2 - box.x - box.width / 2}px, ${d.y + d.height / 2 - box.y - box.height / 2}px) scale(${d.width / size})`
    : 'scale(0)'
  // In the dot's colour early on, because the white goes from under it.
  passing(
    svg,
    [{ transform: 'none', stroke: 'var(--on-lit)' }, { stroke: 'var(--red)', offset: 0.35 }, { transform: there, stroke: 'var(--red)' }],
    DROP,
    { delay: DROP_AT, easing: 'cubic-bezier(.5,0,.3,1)' },
  )
}

/** The white crossing the gap: out of one half, and into the other from the same side. */
function slideLight(half: HTMLElement, arriving: boolean, otherIsAbove: boolean, delay: number) {
  const light = made('wk-light')
  const away = { transform: `translateY(${otherIsAbove ? -101 : 101}%)` }
  const here = { transform: 'none' }
  half.prepend(light)
  if (arriving) run(half, [{ background: 'var(--half)' }, { background: 'var(--half)' }], LIGHT + delay)
  passing(light, arriving ? [away, here] : [here, away], LIGHT, { delay })
  const [dark, bright] = [{ color: 'var(--on-half)' }, { color: 'var(--on-lit)' }]
  run(one('.wk-halfin', half), arriving ? [dark, bright] : [bright, dark], 170, { delay: delay + (arriving ? 60 : 30) })
}

/** The number that was there leaves upwards as the new one comes in under it. */
function rollNumbers(half: HTMLElement, before: string, delay: number) {
  const numbers = one('.wk-num', half)
  const mid = one('.wk-mid', half)
  if (!numbers || !mid) return
  if (!delay) {
    const old = made('wk-num wk-oldnum')
    old.textContent = before
    old.style.top = `${numbers.offsetTop}px`
    mid.append(old)
    passing(old, [{ transform: 'none', opacity: 1 }, { transform: 'translateY(-45%)', opacity: 0 }], 200)
  }
  run(numbers, [{ transform: 'translateY(45%)', opacity: 0 }, { transform: 'none', opacity: 1 }], 260, { delay: delay || 60 })
}

/** Plates go on from the ends of the bar, the inside ones first. */
function loadPlates(half: HTMLElement, delay: number) {
  const sides = [...(one('.wk-mid svg', half)?.children ?? [])].filter((c) => c.tagName === 'g')
  sides.forEach((side, i) => {
    const plates = [...side.children].filter((c) => c.tagName === 'g')
    plates.forEach((plate, n) =>
      run(plate, [{ transform: `translateX(${i === 0 ? -46 : 46}px)`, opacity: 0 }, { transform: 'none', opacity: 1 }], 260, {
        delay: delay + 60 + n * 45,
      }),
    )
  })
}

/**
 * The lifts just finished, ticked off and then slid away. They have left the
 * screen by the time there is anything to play, so this is the copy taken as
 * the tap landed.
 */
function leave(root: HTMLElement, { el, box }: Picture) {
  const at = root.getBoundingClientRect()
  el.classList.add('wk-leaving')
  el.setAttribute('aria-hidden', 'true')
  all('.wk-hit, .wk-feel, .wk-light, .wk-bigtick, .wk-oldnum', el).forEach((x) => x.remove())
  el.style.cssText = `left:${box.x - at.x}px;top:${box.y - at.y}px;width:${box.width}px;height:${box.height}px`
  root.append(el)
  const lit = one('.wk-half.lit', el)
  const dot = lit ? all('.wk-pips i:not(.on)', lit)[0] : undefined
  if (lit) {
    dot?.classList.add('on')
    one('.wk-mid', lit)!.style.visibility = 'hidden'
    drawTick(lit, dot)
    pop(dot, LAND)
  }
  passing(el, [{ transform: 'none' }, { transform: 'translateX(-104%)' }], 300, { delay: NEXT_AT, easing: 'cubic-bezier(.4,0,.2,1)' })
}

interface Picture {
  el: HTMLElement
  box: DOMRect
}

function playPhone(root: HTMLElement, a: PhoneLook, b: PhoneLook, logged: Picture | null) {
  const halves = all(`${HALVES} > .wk-half`, root)
  const same = a.halves.length > 0 && a.halves[0].name === b.halves[0]?.name

  if (same) {
    const from = a.halves.findIndex((h) => h.lit)
    const to = b.halves.findIndex((h) => h.lit)
    b.halves.forEach((now, i) => {
      const before = a.halves[i]
      const half = halves[i]
      if (before?.name !== now.name) return
      const more = now.done > before.done
      const ticked = more && logged !== null
      if (from !== to && (i === from || i === to)) slideLight(half, i === to, i === to ? from < to : to < from, logged && b.halves[from]?.done > a.halves[from]?.done ? DROP_AT : 0)
      if (more) {
        const dot = all('.wk-pips i', half)[now.done - 1]
        if (ticked) {
          drawTick(half, dot)
          run(one('.wk-mid', half), [{ opacity: 0 }, { opacity: 1 }], 180, { delay: BACK })
        }
        pop(dot, ticked ? LAND : 0)
      }
      if (now.numbers !== before.numbers) rollNumbers(half, before.numbers, ticked ? BACK : 0)
      if (now.load !== before.load) loadPlates(half, ticked ? BACK : 0)
    })
    return
  }

  if (a.place === b.place) return
  if (logged) leave(root, logged)
  const delay = logged ? NEXT_AT : 0
  if (b.halves.length === 0) {
    all('.wk-finish .wk-finishin > *, .wk-finish .wk-finishfoot', root).forEach((el, i) =>
      run(el, [{ transform: 'translateY(26px)', opacity: 0 }, { transform: 'none', opacity: 1 }], 320, { delay: delay + 160 + i * 55 }),
    )
    return
  }
  // From the side it's on in the row of names below.
  const side = b.place > a.place ? 104 : -104
  halves.forEach((half, i) => {
    run(half, [{ transform: `translateX(${side}%)` }, { transform: 'none' }], 340, { delay: delay + i * 45, easing: 'cubic-bezier(.2,.7,.2,1)' })
    loadPlates(half, delay + 130 + i * 45)
  })
}

/* ---------- the computer ---------- */

interface DeskLook {
  next: { set: string; box: DOMRect } | null
  done: Set<string>
}

function deskLook(root: Element): DeskLook {
  const next = one('.wk-cell.next', root)
  return {
    next: next && { set: next.dataset.set!, box: next.getBoundingClientRect() },
    done: new Set(all('.wk-cell.done', root).map((c) => c.dataset.set!)),
  }
}

function playDesk(root: HTMLElement, a: DeskLook, b: DeskLook) {
  for (const cell of all('.wk-cell.done', root)) {
    if (a.done.has(cell.dataset.set!)) continue
    run(one('.wk-tick', cell), [{ transform: 'scale(.7)' }, { transform: 'none' }], 320, { easing: SPRING })
    run(one('.wk-tick path', cell), [{ strokeDasharray: 40, strokeDashoffset: 40 }, { strokeDasharray: 40, strokeDashoffset: 0 }], 260, { delay: 60 })
  }
  if (!a.next || !b.next || a.next.set === b.next.set) return
  // The white box goes across as an outline, and fills in where it stops.
  run(one('.wk-cell.next', root), [{ background: 'transparent', color: 'var(--text)' }, { background: 'var(--lit)', color: 'var(--on-lit)' }], 140, {
    delay: 130,
    easing: 'linear',
  })
  const outline = made('wk-outline')
  root.append(outline)
  const at = ({ x, y, width, height }: DOMRect) => ({ left: `${x}px`, top: `${y}px`, width: `${width}px`, height: `${height}px` })
  passing(outline, [at(a.next.box), at(b.next.box)], 230)
}

/* ---------- both ---------- */

const pullUpsDone = () => all('.nb-pips .on', document).length

/** Plays what changed on a workout screen. Put the ref on its outermost element. */
export function useMotion(layout: 'phone' | 'desk'): RefObject<HTMLDivElement> {
  const ref = useRef<HTMLDivElement>(null)
  const last = useRef<{ phone: PhoneLook | null; desk: DeskLook | null; pulls: number } | null>(null)
  const logging = useRef<Picture | null>(null)

  useLayoutEffect(() => {
    const root = ref.current!
    // Only a tap on a lift gets the tick. Sets ticked in a lift's own sheet are
    // seen there.
    const before = (e: Event) => {
      const target = e.target as Element
      const undo = target.closest('[aria-label="Undo"]')
      if (undo && !still()) run(one('svg', undo), [{ transform: 'rotate(-50deg)' }, { transform: 'none' }], 320, { easing: SPRING })
      const halves = target.closest('.wk-half.lit > .wk-hit, .wk-half.lit > .wk-feel') && one(HALVES, root)
      logging.current = halves ? { el: halves.cloneNode(true) as HTMLElement, box: halves.getBoundingClientRect() } : null
    }
    // A switch dragged instead of tapped changes without a click.
    const events = ['click', 'change'] as const
    events.forEach((name) => document.addEventListener(name, before, true))
    return () => events.forEach((name) => document.removeEventListener(name, before, true))
  }, [])

  // After every update, before it's painted.
  useLayoutEffect(() => {
    const root = ref.current!
    const a = last.current
    const b = {
      phone: layout === 'phone' ? phoneLook(root) : null,
      desk: layout === 'desk' ? deskLook(root) : null,
      pulls: pullUpsDone(),
    }
    last.current = b
    // The first look at a screen isn't a change to it.
    if (!a || still()) return
    if (a.phone && b.phone) playPhone(root, a.phone, b.phone, logging.current)
    if (a.desk && b.desk) playDesk(root, a.desk, b.desk)
    if (b.pulls > a.pulls) pop(all('.nb-pips .on', document)[b.pulls - 1])
  })

  return ref
}
