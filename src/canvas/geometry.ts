import type { Direction, Point } from "./layout"
import type { StateGraphEdge, StateGraphNode } from "@/machine/graph"

/**
 * Sizes shared by the layout, the canvas and the SVG export: 20px state names and 14px
 * events, both readable at fit-to-screen zoom.
 */
export const SIZE = {
  leafHeight: 46,
  leafPadX: 20,
  headerHeight: 46,
  chipHeight: 24,
  chipGap: 6,
  pillHeight: 34,
  /** The line a guarded transition's condition takes under its event. */
  guardLine: 15,
  pillPadX: 14,
  diamond: 18,
  kindIcon: 14,
  finalIcon: 20,
  countPadX: 7,
  regionPad: 28,
  /** A state's description wraps at this width, in lines this tall. */
  descriptionWidth: 220,
  descriptionLine: 18
} as const

// The stacks match --sc-font and --sc-font-mono in styles.css, so a blocked Geist measures with what renders.
const SANS = `"Geist Variable", ui-sans-serif, system-ui, sans-serif`
const MONO = `"Geist Mono Variable", ui-monospace, monospace`

/** The font each kind of label is drawn in, as canvas text measures it. */
const fontsOf = (sans: string, mono: string) => ({
  state: `600 20px ${sans}`,
  parent: `600 16px ${sans}`,
  pill: `600 14px ${sans}`,
  chip: `500 12px ${mono}`,
  guard: `500 11px ${mono}`,
  description: `400 13px ${sans}`,
  count: `600 12px ${mono}`
})
export type Fonts = ReturnType<typeof fontsOf>

export const FAMILY = { sans: SANS, mono: MONO } as const
export const FONT = fontsOf(SANS, MONO)

const themed = new Map<string, Fonts>()
/**
 * The fonts in effect on `element`: the page's `--autoviz-font` and `--autoviz-font-mono`, or the defaults.
 * The same families give the same object, so reading them on every render doesn't lay the chart out again.
 */
export function fontsOn(element: Element | null): Fonts {
  if (element === null) return FONT
  const style = getComputedStyle(element)
  const sans = style.getPropertyValue("--sc-font").trim() || SANS
  const mono = style.getPropertyValue("--sc-font-mono").trim() || MONO
  if (sans === SANS && mono === MONO) return FONT
  const key = `${sans}\n${mono}`
  const fonts = themed.get(key) ?? fontsOf(sans, mono)
  themed.set(key, fonts)
  return fonts
}

export interface Size {
  readonly width: number
  readonly height: number
}

/** Space kept clear around a fitted chart: the floating chrome. */
export interface Inset {
  readonly x: number
  readonly top: number
  readonly bottom: number
}

/** The space a chart is fitted to: clear of the control bar below. */
export const EMBED_INSET: Inset = { x: 32, top: 32, bottom: 84 }

/** How far readers can zoom. A chart that opens smaller lowers the minimum to match. */
export const ZOOM = { min: 0.1, max: 2.5 } as const
/** Small machines grow up to this zoom. */
export const MAX_FIT = 1.5

/** What `inset` leaves of `area`, at least 1px each way. */
export const roomIn = (area: Size, inset: Inset): Size => ({
  width: Math.max(1, area.width - 2 * inset.x),
  height: Math.max(1, area.height - inset.top - inset.bottom)
})

/** The zoom that fits a `chart`-sized layout in `area` inside `inset`, capped at `max`. */
export function fitScale(chart: Size, area: Size, inset: Inset, max: number) {
  const room = roomIn(area, inset)
  return Math.min(max, room.width / chart.width, room.height / chart.height)
}

/** How large an embed opens: "fit" for the whole chart, a zoom, or undefined to favour readable labels. */
export type ChartSize = "fit" | number | undefined

/** The `size` attribute: `fit`, `0.8` or `80%`. Anything else is the default. */
export function parseSize(raw: string | undefined): ChartSize {
  // A page's script can set the property to a number.
  const text = String(raw ?? "").trim()
  if (text === "fit") return "fit"
  const zoom = Number.parseFloat(text) / (text.endsWith("%") ? 100 : 1)
  return zoom > 0 ? Math.min(ZOOM.max, Math.max(ZOOM.min, zoom)) : undefined
}

/** The zoom that keeps event labels readable. */
const READABLE = 0.6

/** The zoom an embed opens at. By default the whole chart, or READABLE where that is larger. */
export function openingZoom(chart: Size, area: Size, inset: Inset, max: number, size: ChartSize): number {
  if (size !== undefined && size !== "fit") return size
  const fit = fitScale(chart, area, inset, max)
  return size === "fit" ? fit : Math.max(READABLE, fit)
}

/** Where a chart sits at `zoom`: centred where it fits, from its start where it overflows. */
export function openingView(
  chart: Size & { readonly x: number; readonly y: number },
  area: Size,
  inset: Inset,
  zoom: number
) {
  const room = roomIn(area, inset)
  return {
    x: inset.x + Math.max(0, (room.width - chart.width * zoom) / 2) - chart.x * zoom,
    y: inset.top + Math.max(0, (room.height - chart.height * zoom) / 2) - chart.y * zoom,
    zoom
  }
}

/**
 * The direction that shows the chart larger in `area`: a long chain reads better top to bottom in a wide column, and
 * a wide machine left to right in a short one. Right on a tie, such as a small machine that fits either way.
 */
export const roomier = (right: Size, down: Size, area: Size, inset: Inset, max: number): Direction =>
  fitScale(down, area, inset, max) > fitScale(right, area, inset, max) ? "DOWN" : "RIGHT"

/** `points` with its ends pulled in by `start` and `end`, keeping at least half of the first and last segments. */
export function shorten(points: ReadonlyArray<Point>, start: number, end: number): ReadonlyArray<Point> {
  const pull = (from: Point | undefined, to: Point | undefined, by: number): Array<Point> => {
    if (from === undefined || to === undefined) return []
    const length = Math.hypot(to.x - from.x, to.y - from.y)
    const part = length === 0 ? 0 : Math.min(by / length, 0.5)
    return [{ x: from.x + (to.x - from.x) * part, y: from.y + (to.y - from.y) * part }]
  }
  if (points.length < 2) return points
  return [...pull(points[0], points[1], start), ...points.slice(1, -1), ...pull(points.at(-1), points.at(-2), end)]
}

/** A point in a path, to a tenth of a pixel. */
const at = ({ x, y }: Point) => `${Math.round(x * 10) / 10} ${Math.round(y * 10) / 10}`

/** An orthogonal line through `points` as an SVG path, its corners rounded. */
export function roundedPath(points: ReadonlyArray<Point>, radius = 8): string {
  const [first, ...rest] = points
  if (first === undefined) return ""
  /** The point `by` px from `from` on the way to `to`. */
  const towards = (from: Point, to: Point, by: number) => {
    const part = by / (Math.hypot(to.x - from.x, to.y - from.y) || 1)
    return { x: from.x + (to.x - from.x) * part, y: from.y + (to.y - from.y) * part }
  }
  return [
    `M${at(first)}`,
    ...rest.map((point, i) => {
      const [prev, next] = [points[i], rest[i + 1]]
      if (prev === undefined || next === undefined) return `L${at(point)}`
      const room = Math.min(
        Math.hypot(point.x - prev.x, point.y - prev.y),
        Math.hypot(next.x - point.x, next.y - point.y)
      )
      const r = Math.min(radius, room / 2)
      return `L${at(towards(point, prev, r))} Q${at(point)} ${at(towards(point, next, r))}`
    })
  ].join(" ")
}

/** Ids of a state and its ancestors, the state first. */
export function ancestry(id: string, parents: ReadonlyMap<string, string>): Array<string> {
  const parent = parents.get(id)
  return parent === undefined ? [id] : [id, ...ancestry(parent, parents)]
}

/**
 * The state a transition's pill sits in: the innermost one holding both ends, or the end itself when it holds the
 * other. A self-transition's pill sits beside its state, in the state's parent.
 */
export function pillHome(
  edge: { readonly source: string; readonly target: string },
  parents: ReadonlyMap<string, string>
) {
  const from = edge.source === edge.target ? ancestry(edge.source, parents).slice(1) : ancestry(edge.source, parents)
  const to = new Set(ancestry(edge.target, parents))
  // The machine root holds everything, so only a self-transition on the root itself finds none.
  return from.find((id) => to.has(id))
}

/** `text` broken into lines no wider than `max`, as `measure` sizes them. A word longer than `max` gets a line of its own. */
export function wrap(text: string, max: number, measure: (line: string) => number): Array<string> {
  const lines: Array<string> = []
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const last = lines.at(-1)
    if (last !== undefined && measure(`${last} ${word}`) <= max) lines[lines.length - 1] = `${last} ${word}`
    else lines.push(word)
  }
  return lines
}

/** What a state does, drawn as a row each under its name: on the way in, while there, on the way out. */
export interface Chip {
  readonly kind: "entry" | "invoke" | "exit"
  readonly text: string
}
/** Each action once, however often it runs. */
const once = (actions: ReadonlyArray<string>) => [...new Set(actions)].join(", ")

export const chipsOf = (state: StateGraphNode): Array<Chip> => [
  ...(state.entry === undefined ? [] : [{ kind: "entry" as const, text: once(state.entry) }]),
  ...state.invokes.map((src) => ({ kind: "invoke" as const, text: src })),
  ...(state.exit === undefined ? [] : [{ kind: "exit" as const, text: once(state.exit) }])
]
export const chipLabel = (chip: Chip) => (chip.text === "" ? chip.kind : `${chip.kind} ${chip.text}`)

/** An event as its label names it. */
export const eventName = ({ label, actor }: StateGraphEdge) =>
  actor?.twin === undefined ? label : `${label} (${actor.id ?? `#${actor.twin}`})`

/** An event with the number its label carries, in words. */
export const branchName = (edge: StateGraphEdge) =>
  edge.branch === undefined ? eventName(edge) : `${eventName(edge)} (branch ${edge.branch})`

const GUARD_LENGTH = 20
const withoutContext = (guard: string) => guard.replaceAll(/\bcontext\./g, "")

/** Whether an edge's label cuts its condition short. */
export const isGuardCut = ({ guard }: StateGraphEdge) =>
  guard !== undefined && withoutContext(guard).length > GUARD_LENGTH

/**
 * An edge's condition as its label shows it: in brackets, without the `context.` every guard starts with, and cut
 * short when it still runs long. The whole condition is the label's description.
 */
export function guardLabel(edge: StateGraphEdge) {
  if (edge.guard === undefined) return undefined
  const short = withoutContext(edge.guard)
  return `[${isGuardCut(edge) ? `${short.slice(0, GUARD_LENGTH - 1)}…` : short}]`
}
