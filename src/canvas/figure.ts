/**
 * Opt-in flowchart shapes and colours from state tags, with Mermaid's names so they read at a glance:
 * `tags: ["shape:diamond", "color:#6b71a8"]`. States without these tags keep the rounded box.
 */
import type { Size } from "./geometry"
import type { Point } from "./layout"

export const FIGURES = [
  "rect",
  "rounded",
  "stadium",
  "subroutine",
  "cylinder",
  "circle",
  "diamond",
  "hexagon",
  "parallelogram",
  "trapezoid"
] as const
export type Figure = (typeof FIGURES)[number]

const isFigure = (name: string): name is Figure => FIGURES.some((figure) => figure === name)

/** The first `shape:<name>` tag naming a known figure. */
export function figureOf(tags: ReadonlyArray<string>): Figure | undefined {
  for (const tag of tags) {
    const name = tag.startsWith("shape:") ? tag.slice(6) : ""
    if (isFigure(name)) return name
  }
  return undefined
}

/** The first `color:<css>` tag; only hex and named colours, since the value lands in markup. */
export function tagColor(tags: ReadonlyArray<string>): string | undefined {
  for (const tag of tags) {
    const value = tag.startsWith("color:") ? tag.slice(6) : ""
    if (/^(#[0-9a-f]{3,8}|[a-z]+)$/i.test(value)) return value
  }
  return undefined
}

/**
 * The outline of a state drawn in `color`: the colour itself, darker on a light chart or lighter on a dark one only as
 * far as it takes to stand 3:1 from the canvas, dimmed too.
 */
export const tintOutline = (color: string, light = 0.55, dark = 0.64) =>
  `light-dark(oklch(from ${color} min(l, ${light}) c h), oklch(from ${color} max(l, ${dark}) c h))`

/**
 * The box a figure needs so a content box centred in it stays inside the outline.
 * Each case solves its outline for the content's corners; boxes need nothing extra.
 */
export function figureSize(figure: Figure | undefined, width: number, height: number): Size {
  switch (figure) {
    case "diamond":
      // A corner (w/2, h/2) is inside when w/W + h/H <= 1: doubling both is the smallest area.
      return { width: width * 2, height: height * 2 }
    case "circle": {
      // A circle, never an oval: the corners sit on it.
      const diameter = Math.hypot(width, height)
      return { width: diameter, height: diameter }
    }
    case "hexagon":
      // The top and bottom edges are 60% of the width.
      return { width: width / 0.6, height }
    case "parallelogram":
    case "trapezoid":
      // The slants take 15% from each side at the top or bottom, leaving 70% straight above or below.
      return { width: width / 0.7, height }
    case "cylinder":
      // Rims of 10px radius: the top one's front dips 20px in, so 20px both ends keeps content centred.
      return { width, height: height + 40 }
    default:
      return { width, height }
  }
}

/** The straight-sided figures' corners, as fractions of the box, clockwise. */
const CORNERS = {
  diamond: [
    [0.5, 0],
    [1, 0.5],
    [0.5, 1],
    [0, 0.5]
  ],
  hexagon: [
    [0.2, 0],
    [0.8, 0],
    [1, 0.5],
    [0.8, 1],
    [0.2, 1],
    [0, 0.5]
  ],
  parallelogram: [
    [0.15, 0],
    [1, 0],
    [0.85, 1],
    [0, 1]
  ],
  trapezoid: [
    [0.15, 0],
    [0.85, 0],
    [1, 1],
    [0, 1]
  ]
} as const satisfies Partial<Record<Figure, ReadonlyArray<readonly [number, number]>>>

/** The corner radius each rounded box asks for; half its shorter side caps it. */
const cornerRadius = (figure: "rect" | "rounded" | "stadium" | "subroutine", h: number) =>
  figure === "rounded" ? 14 : figure === "stadium" ? h / 2 : 2

const rimHeight = (h: number) => Math.min(10, h / 4)

export type Side = "top" | "right" | "bottom" | "left"

/** How far in from `side` of a w×h box the outline is, `at` px along that side from its top or left end. */
export function outlineInset(figure: Figure | undefined, side: Side, at: number, w: number, h: number): number {
  const flat = side === "top" || side === "bottom"
  const [length, depth] = flat ? [w, h] : [h, w]
  /** The dip `along` px from the start of a quarter-ellipse that is `rx` long and `ry` deep. */
  const dip = (along: number, rx: number, ry: number) =>
    along >= rx ? 0 : ry * (1 - Math.sqrt(1 - ((rx - Math.max(0, along)) / rx) ** 2))
  const fromEnd = Math.min(at, length - at)
  switch (figure) {
    case undefined:
      return 0
    case "rect":
    case "rounded":
    case "stadium":
    case "subroutine": {
      const radius = Math.min(cornerRadius(figure, h), w / 2, h / 2)
      return dip(fromEnd, radius, radius)
    }
    case "circle":
      return dip(fromEnd, length / 2, depth / 2)
    case "cylinder":
      return flat ? dip(fromEnd, w / 2, rimHeight(h)) : dip(fromEnd, rimHeight(h), w / 2)
    case "diamond":
    case "hexagon":
    case "parallelogram":
    case "trapezoid": {
      const near = side === "top" || side === "left"
      // Along the side, then in from it.
      const corners = CORNERS[figure].map(([x, y]) => {
        const [along, across] = flat ? [x, y] : [y, x]
        return [along * length, (near ? across : 1 - across) * depth] as const
      })
      const insets = corners.flatMap(([a1, d1], i) => {
        const [a2, d2] = corners[(i + 1) % corners.length] ?? [a1, d1]
        if (at < Math.min(a1, a2) || at > Math.max(a1, a2)) return []
        return a1 === a2 ? [d1, d2] : [d1 + ((d2 - d1) * (at - a1)) / (a2 - a1)]
      })
      return insets.length === 0 ? 0 : Math.min(...insets)
    }
  }
}

/**
 * The active mark takes the place of a state's outline, `width` thicker. Around an outline whose colour says something
 * the fill and icon don't (a change, a warning, the page's own colour) it is a ring, from `gap` out to `reach`, so both
 * can be read.
 */
export const RING = { width: 3, gap: 1.5, reach: 4.5 } as const
/** The widest a shape's outline gets, in px: any wider would reach out into the gap of its ring. */
export const FIGURE_LINE = 2
/** How much further out a line stops at a ring that stands apart: see `ringReach`. */
export const APART = RING.reach / RING.width
/** The dashes around a selected state, set out past the ring when it has one. */
export const SELECTED = { width: 2, gap: 2, ringedGap: 6 } as const

/**
 * How far the ring reaches from the outline, measured straight out of `side` at `at`: further where the outline slopes.
 * The ring's edge is the furthest out of the circles centred along the outline.
 */
export function ringReach(figure: Figure | undefined, side: Side, at: number, w: number, h: number): number {
  const length = side === "top" || side === "bottom" ? w : h
  const here = outlineInset(figure, side, at, w, h)
  let reach: number = RING.width
  for (let along = -RING.width; along <= RING.width; along += 0.25) {
    if (at + along < 0 || at + along > length) continue
    const out = here - outlineInset(figure, side, at + along, w, h)
    reach = Math.max(reach, out + Math.sqrt(RING.width ** 2 - along ** 2))
  }
  return reach
}

/** How far from its state a line stops: outside the outermost mark around it. `ring` is the state's `ringReach`. */
export function markReach(ring: number, state: { active: boolean; selected: boolean; apart: boolean }): number {
  const gap = state.active ? SELECTED.ringedGap : SELECTED.gap
  if (state.selected) return (ring * (gap + SELECTED.width)) / RING.width
  if (!state.active) return 0
  return state.apart ? ring * APART : ring
}

/** The dot-and-arrow into an initial state, measured from the state's top left corner. */
export interface StartArrow {
  /** Where the dot's left edge is. */
  readonly x: number
  /** The line the arrow runs along. */
  readonly y: number
  /** From the dot's left edge to the arrow's tip. */
  readonly length: number
}

/** The start arrow with its tip on the state's outline, or on the `mark` around it. */
export function startArrow(
  figure: Figure | undefined,
  { width, height }: Size,
  mark: (ring: number) => number
): StartArrow {
  // Near the top of a box; a quarter of the way down a shape, where its left side faces the arrow.
  const y = figure === undefined ? 8 : height / 4
  const inset = outlineInset(figure, "left", y, width, height)
  const reach = mark(ringReach(figure, "left", y, width, height))
  // Clear of the mark, it moves out while that keeps the dot inside the parent, then the arrow shortens.
  const shift = Math.min(reach, inset)
  return { x: inset - shift - 26, y, length: 26 - (reach - shift) }
}

export interface LineEnd {
  /** Where the line meets the outline. */
  readonly point: Point
  /** How much shorter the line is while the state is active, so it stops at the ring. */
  readonly ring: number
}

/** A line's end on a state's box, carried straight on to the outline drawn in it. */
export function lineEnd(figure: Figure | undefined, box: Point & Size, point: Point): LineEnd {
  const x = point.x - box.x
  const y = point.y - box.y
  const { width: w, height: h } = box
  const on = (distance: number) => Math.abs(distance) < 0.5
  const side = on(y) ? "top" : on(y - h) ? "bottom" : on(x) ? "left" : on(x - w) ? "right" : undefined
  if (side === undefined) return { point, ring: 0 }
  const at = side === "top" || side === "bottom" ? x : y
  const inset = outlineInset(figure, side, at, w, h)
  const moved = {
    top: { x: point.x, y: point.y + inset },
    bottom: { x: point.x, y: point.y - inset },
    left: { x: point.x + inset, y: point.y },
    right: { x: point.x - inset, y: point.y }
  }
  return { point: moved[side], ring: ringReach(figure, side, at, w, h) }
}

/** The outline of `figure` in the box (x, y, w, h), as an SVG path. */
export function outlinePath(figure: Figure, x: number, y: number, w: number, h: number): string {
  const r = (v: number) => Math.round(v * 10) / 10
  const poly = (...points: ReadonlyArray<readonly [number, number]>) =>
    points.map(([px, py], i) => `${i === 0 ? "M" : "L"}${r(x + px * w)} ${r(y + py * h)}`).join(" ") + " Z"
  const box = (figure: "rect" | "rounded" | "stadium" | "subroutine") => {
    const k = Math.min(cornerRadius(figure, h), w / 2, h / 2)
    const arc = (ex: number, ey: number) => `A${r(k)} ${r(k)} 0 0 1 ${r(ex)} ${r(ey)}`
    return [
      `M${r(x + k)} ${r(y)} H${r(x + w - k)}`,
      arc(x + w, y + k),
      `V${r(y + h - k)}`,
      arc(x + w - k, y + h),
      `H${r(x + k)}`,
      arc(x, y + h - k),
      `V${r(y + k)}`,
      arc(x + k, y),
      "Z"
    ].join(" ")
  }
  switch (figure) {
    case "rect":
    case "rounded":
    case "stadium":
      return box(figure)
    case "subroutine":
      // The predefined-process bars: open subpaths only add strokes, not fill.
      return `${box(figure)} M${r(x + 8)} ${r(y)} V${r(y + h)} M${r(x + w - 8)} ${r(y)} V${r(y + h)}`
    case "cylinder": {
      const ry = rimHeight(h)
      const rim = (to: number, sweep: number) => `A${r(w / 2)} ${r(ry)} 0 0 ${sweep} ${r(to)} ${r(y + ry)}`
      return (
        `M${r(x)} ${r(y + ry)} ${rim(x + w, 1)} V${r(y + h - ry)} ` +
        `A${r(w / 2)} ${r(ry)} 0 0 1 ${r(x)} ${r(y + h - ry)} Z M${r(x + w)} ${r(y + ry)} ${rim(x, 1)}`
      )
    }
    case "circle":
      return `M${r(x)} ${r(y + h / 2)} A${r(w / 2)} ${r(h / 2)} 0 1 1 ${r(x + w)} ${r(y + h / 2)} A${r(w / 2)} ${r(h / 2)} 0 1 1 ${r(x)} ${r(y + h / 2)} Z`
    case "diamond":
    case "hexagon":
    case "parallelogram":
    case "trapezoid":
      return poly(...CORNERS[figure])
  }
}
