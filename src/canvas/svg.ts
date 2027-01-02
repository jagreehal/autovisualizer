/**
 * The chart as one self-contained SVG, for places that can't run JavaScript: a README, a pull
 * request, an issue. Several frames make it an animation that steps through them with CSS alone.
 * Pure and deterministic: the same chart and frames always give the same bytes.
 */
import { FIGURE_LINE, RING, figureOf, outlinePath, startArrow, tagColor, tintOutline } from "./figure"
import { finalTone } from "./final-tone"
import { eventName, chipsOf, guardLabel, roundedPath, SIZE, shorten } from "./geometry"
import { DARK, LIGHT, LINE_WIDTH, RADIUS, contrasting } from "./palette"

import type { Change } from "./diff"
import type { Laidout, Point, StateFlowNode } from "./layout"
import type { ChartTheme, Token } from "./palette"

export interface Frame {
  /** Ids of the active states, as the simulation reports them. */
  readonly active: ReadonlyArray<string>
  /** What happened to get here, shown as the caption: "start", or the event sent. */
  readonly caption: string
}

export interface SvgOptions {
  /** The title a screen reader announces. */
  readonly title: string
  /** How long each frame shows. */
  readonly stepMs?: number
  /** The page's own colours. Without one, the SVG follows the reader's light or dark scheme. */
  readonly theme?: ChartTheme
  /** A diff's added and removed states and edges, by id (see diff.ts). */
  readonly changes?: ReadonlyMap<string, Change> | undefined
  /** The colours the page gave states, by id. */
  readonly colors?: ReadonlyMap<string, string> | undefined
}

const FONT = `Geist, "Geist Variable", ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif`
const MONO = `"Geist Mono", "Geist Mono Variable", ui-monospace, monospace`
const MARGIN = 24
/** Stands in for the scope id until the content it's hashed from is complete. */
const SCOPE = "\u0000scope"
const CAPTION = 44

/** The chart's icons, on Lucide's 24px grid. */
const ICON = {
  final: `<circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="1"/>`,
  failed: `<circle cx="12" cy="12" r="10"/><path d="M15 9l-6 6M9 9l6 6"/>`,
  done: `<circle cx="12" cy="12" r="10"/><path d="M16 9l-5.5 5.5L8 12"/>`,
  after: `<circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>`,
  entry: `<path d="M10 17l5-5-5-5M15 12H3M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4"/>`,
  exit: `<path d="M16 17l5-5-5-5M21 12H9M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/>`,
  invoke: `<rect x="3" y="3" width="8" height="8" rx="2"/><path d="M7 11v4a2 2 0 0 0 2 2h4"/><rect x="13" y="13" width="8" height="8" rx="2"/>`,
  warn: `<path d="M12 4L2.5 20.5h19zM12 10v4M12 17.5h.01"/>`,
  inferred: `<circle cx="12" cy="12" r="10"/><path d="M9.1 9a3 3 0 0 1 5.8 1c0 2-3 3-3 3M12 17h.01"/>`
} as const

/** An icon `size` px across, centred on (x, y). */
const icon = (name: keyof typeof ICON, x: number, y: number, size: number, color: string, weight = 2.5) =>
  `<g transform="translate(${n(x - size / 2)} ${n(y - size / 2)}) scale(${Math.round((size / 24) * 1000) / 1000})" fill="none" stroke="${color}" stroke-width="${weight}" stroke-linecap="round" stroke-linejoin="round">${ICON[name]}</g>`

/** The icon a timer's or an actor's event leads with. */
const EVENT_ICON = new Map<string, keyof typeof ICON>([
  ["after", "after"],
  ["done", "done"],
  ["error", "failed"]
])

/** A final state's tone, as its tokens name it. */
const FINAL_TOKEN = { final: "final", errorFinal: "error-final" } as const

const n = (value: number) => String(Math.round(value * 10) / 10)
/** Text for the SVG: an XML document can't hold control characters, such as a terminal's colour codes. */
const escape = (text: string) =>
  text
    .replace(/[^\P{Cc}\t\n\r]/gu, "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
/** The palette's custom properties that `drawn` uses, and those they are derived from. */
function vars(palette: Readonly<Record<Token, string>>, drawn: string): string {
  const used = new Map<string, string>()
  const collect = (text: string) => {
    for (const [token, value] of Object.entries(palette)) {
      if (used.has(token) || !text.includes(`var(--sc-${token})`)) continue
      used.set(token, value)
      collect(value)
    }
  }
  collect(drawn)
  return [...used].map(([token, value]) => `--sc-${token}:${value}`).join(";")
}
/** Keyframe stops are rounded, so the same chart always writes the same bytes. */
const pct = (fraction: number) => `${Math.round(fraction * 10000) / 100}%`

/** FNV-1a: a scope id from the content, so two charts inlined in one page don't share styles. */
function hash(text: string): string {
  let h = 0x811c9dc5
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193)
  return (h >>> 0).toString(36)
}

/** Step-end keyframes holding `values[i]` through frame i. */
function keyframes(name: string, property: string, values: ReadonlyArray<string>): string {
  const stops = values.map((value, i) => `${pct(i / values.length)}{${property}:${value}}`).join("")
  return `@keyframes ${name}{${stops}100%{${property}:${values.at(-1) ?? ""}}}`
}

export function toSvg(laidout: Laidout, frames: ReadonlyArray<Frame>, options: SvgOptions): string {
  const animated = frames.length > 1
  const stepMs = options.stepMs ?? 1400
  const { theme } = options
  const radius = Math.min(theme?.radius ?? RADIUS.state, RADIUS.max)
  const eventRadius = theme?.eventRadius ?? RADIUS.event
  const groupRadius = theme?.groupRadius ?? RADIUS.group
  const lineWidth = theme?.lineWidth ?? LINE_WIDTH

  // React Flow positions children relative to their parent; the SVG needs them absolute.
  const origin = new Map<string, Point>()
  for (const node of laidout.nodes) {
    const parent = node.parentId === undefined ? { x: 0, y: 0 } : (origin.get(node.parentId) ?? { x: 0, y: 0 })
    origin.set(node.id, { x: parent.x + node.position.x, y: parent.y + node.position.y })
  }
  const width = Math.max(...laidout.nodes.map((node) => (origin.get(node.id)?.x ?? 0) + (node.width ?? 0))) + MARGIN * 2
  const chartHeight = Math.max(...laidout.nodes.map((node) => (origin.get(node.id)?.y ?? 0) + (node.height ?? 0)))
  const height = chartHeight + MARGIN * 2 + (animated ? CAPTION : 0)

  // Layered as the canvas is: containers, then lines, then states, then pills, so no line or
  // casing ever crosses a state's ring or a pill's text.
  const parents: Array<string> = []
  const starts: Array<string> = []
  const lines: Array<string> = []
  const states: Array<string> = []
  const pills: Array<string> = []
  const captions: Array<string> = []
  const css: Array<string> = []
  const motion: Array<string> = []
  /** Shows the elements of class `name` only in the frames `on` holds for. */
  const during = (name: string, on: (frame: Frame) => boolean) => {
    const shown = frames.map((frame) => (on(frame) ? "1" : "0"))
    css.push(`.${name}{opacity:${shown.at(-1)}}`)
    if (animated)
      motion.push(
        keyframes(`${SCOPE}-${name}`, "opacity", shown),
        `.${name}{animation:${SCOPE}-${name} var(--cycle) step-end infinite}`
      )
  }
  /** Adds what `draw` gives for each frame to `layer`: once when the frames agree, else each version in its frames. */
  const eachFrame = (layer: Array<string>, draw: (frame: Frame) => string) => {
    const versions = new Set(frames.map(draw))
    for (const version of versions) {
      if (versions.size === 1) {
        layer.push(version)
        continue
      }
      const name = `v${css.length}`
      layer.push(`<g class="${name}">${version}</g>`)
      during(name, (frame) => draw(frame) === version)
    }
  }
  const changeOf = (id: string) => options.changes?.get(id)
  /** The colour a state is drawn in, escaped: a change's, then the page's, then its own `color:` tag's. */
  const colorOf = ({ id, tags }: StateFlowNode["data"]["state"]) => {
    const change = changeOf(id)
    if (change !== undefined) return `var(--sc-${change})`
    const color = options.colors?.get(id) ?? tagColor(tags)
    return color === undefined ? undefined : escape(color)
  }
  const figures = new Set(
    laidout.nodes.flatMap(({ data: { state } }) =>
      state.children.length === 0 && figureOf(state.tags) !== undefined ? [state.id] : []
    )
  )
  /** How wide a state's outline is drawn. */
  const weightOf = (id: string) => (figures.has(id) ? Math.min(lineWidth, FIGURE_LINE) : lineWidth)
  /** How far from a state's box a line stops: outside its outline and, while active, its ring. `ring` is its `ringReach`. */
  const markOf = (
    ring: number,
    state: { readonly active: boolean; readonly apart: boolean; readonly weight: number }
  ) => {
    const mark = state.active ? (state.apart ? RING.reach : RING.width) : 0
    return (ring * (mark + state.weight / 2)) / RING.width
  }
  const struck = (id: string) => (changeOf(id) === "removed" ? ` text-decoration="line-through"` : "")
  const text = (
    x: number,
    y: number,
    size: number,
    fill: string,
    value: string,
    anchor = "start",
    extra = "",
    after = ""
  ) =>
    `<text x="${n(x)}" y="${n(y)}"${anchor === "start" ? "" : ` text-anchor="${anchor}"`} dominant-baseline="central" font-size="${size}" font-weight="600" fill="${fill}"${after === "" ? `${extra}>${escape(value)}` : `><tspan${extra}>${escape(value)}</tspan>${after}`}</text>`

  for (const node of laidout.nodes) {
    const { state, machineId, isRoot, isInitial, isRegion, isUnreachable, hasUnresolved } = node.data
    const at = origin.get(node.id) ?? { x: 0, y: 0 }
    const w = node.width ?? 0
    const h = node.height ?? 0
    const box = `x="${n(at.x)}" y="${n(at.y)}" width="${n(w)}" height="${n(h)}"`
    const change = changeOf(state.id)
    const own = colorOf(state)
    const isParent = state.children.length > 0
    const isActive = (frame: Frame) => !isParent && frame.active.includes(state.id)
    const figure = isParent ? undefined : figureOf(state.tags)
    const apart = isUnreachable || own !== undefined
    const weight = weightOf(state.id)
    if (isInitial)
      eachFrame(starts, (frame) => {
        const { x, y, length } = startArrow(figure, { width: w, height: h }, (ring) =>
          markOf(ring, { active: isActive(frame), apart, weight })
        )
        return (
          `<g transform="translate(${n(at.x + x)} ${n(at.y + y)})" fill="var(--sc-edge)"><circle cx="5" r="4"/>` +
          `<path d="M5 0H${n(length - 6)}" stroke="var(--sc-edge)" stroke-width="2"/><path d="M${n(length - 7)} -4.5L${n(length)} 0L${n(length - 7)} 4.5z"/></g>`
        )
      })
    const flags = [
      ...(isUnreachable ? [{ name: "warn", size: 10, weight: 3 } as const] : []),
      ...(hasUnresolved ? [{ name: "inferred", size: 12, weight: 2.5 } as const] : [])
    ].map(
      ({ name, size, weight }) =>
        `<circle cx="${n(at.x + w + 2)}" cy="${n(at.y - 2)}" r="11" fill="var(--sc-${name})" stroke="var(--sc-canvas)" stroke-width="2"/>` +
        icon(name, at.x + w + 2, at.y - 2, size, "var(--sc-canvas)", weight)
    )
    if (isParent) {
      const header = SIZE.headerHeight
      if (isRoot) {
        // Clear by default, so drawn only when the theme fills it.
        if (theme?.colors.header !== undefined)
          parents.push(
            `<rect x="${n(at.x)}" y="${n(at.y)}" width="${n(w)}" height="${header}" rx="6" fill="var(--sc-header)"/>`
          )
      } else {
        const dash = isRegion || change === "removed" ? ` stroke-dasharray="6 5"` : ""
        parents.push(
          `<rect ${box} rx="${n(groupRadius)}" fill="var(--sc-parent)" stroke="${own ?? "var(--sc-parent-border)"}" stroke-width="${n(lineWidth)}"${dash}/>`
        )
        if (theme?.colors["parent-header"] !== undefined)
          parents.push(
            `<path d="M${n(at.x)} ${n(at.y + header)}v${n(groupRadius - header)}a${n(groupRadius)} ${n(groupRadius)} 0 0 1 ${n(groupRadius)} -${n(groupRadius)}h${n(w - 2 * groupRadius)}a${n(groupRadius)} ${n(groupRadius)} 0 0 1 ${n(groupRadius)} ${n(groupRadius)}v${n(header - groupRadius)}z" fill="var(--sc-parent-header)"/>`
          )
      }
      parents.push(
        text(
          at.x + 16,
          at.y + header / 2,
          16,
          "var(--sc-canvas-fg)",
          state.key || machineId,
          "start",
          struck(state.id),
          state.kind === "parallel" ? `<tspan dx="14" font-size="11" fill-opacity="0.7">PARALLEL</tspan>` : ""
        ),
        ...flags
      )
      continue
    }
    const tone = isUnreachable ? "warn" : state.kind === "final" ? FINAL_TOKEN[finalTone(state.tags)] : undefined
    const wash = isUnreachable ? undefined : own
    const fill = wash
      ? `color-mix(in oklab, ${wash} 18%, var(--sc-canvas))`
      : tone
        ? `var(--sc-${tone}-fill)`
        : "var(--sc-node)"
    const dash = change === "removed" ? ` stroke-dasharray="6 5"` : ""
    const stroke = change
      ? `var(--sc-${change})`
      : wash
        ? tintOutline(wash)
        : tone
          ? `var(--sc-${tone}-border)`
          : "var(--sc-node-border)"
    const color = tone && !wash ? `var(--sc-${tone}-fg)` : "var(--sc-node-fg)"
    // The active mark, shown in the frames the state is active: the outline stroked wide behind the state.
    const outline =
      figure === undefined ? `<rect ${box} rx="${n(radius)}"` : `<path d="${outlinePath(figure, at.x, at.y, w, h)}"`
    const ring = frames.some(isActive) ? `r${css.length}` : undefined
    if (ring !== undefined) {
      states.push(
        `<g class="${ring}" fill="none" stroke-linejoin="round">`,
        // Measured from the outside of the state's own line, half of which lies outside its box here.
        ...(!apart
          ? [`${outline} stroke="var(--sc-active)" stroke-width="${n(2 * RING.width + weight)}"/>`]
          : [
              `${outline} stroke="var(--sc-active)" stroke-width="${n(2 * RING.reach + weight)}"/>`,
              `${outline} stroke="var(--sc-canvas)" stroke-width="${n(2 * RING.gap + weight)}"/>`
            ]),
        `</g>`
      )
      during(ring, isActive)
    }
    states.push(`${outline} fill="${fill}" stroke="${stroke}" stroke-width="${n(weight)}"${dash}/>`)
    // The accent takes the outline's place, and washes a state that isn't a final.
    if (ring !== undefined && !apart)
      states.push(
        `${outline} class="${ring}" fill="${tone === undefined ? "var(--sc-active-fill)" : "none"}" stroke="var(--sc-active)" stroke-width="${n(weight)}"/>`
      )
    // Content sits in the box the layout measured, centred inside a shape's padded one: the name, the description,
    // then a chip for each thing the state runs, 4px apart.
    const { width: inner } = node.data.content ?? { width: w }
    const left = at.x + (w - inner) / 2
    const chips = chipsOf(state)
    const about = node.data.lines ?? []
    const nameHeight = chips.length > 0 ? 30 : 20
    const aboutHeight = about.length * SIZE.descriptionLine
    const chipsHeight = chips.length * (SIZE.chipHeight + SIZE.chipGap) - SIZE.chipGap
    const block = nameHeight + (about.length > 0 ? 4 + aboutHeight : 0) + (chips.length > 0 ? 4 + chipsHeight : 0)
    const top = at.y + (h - block) / 2
    const nameY = top + nameHeight / 2
    // A shape's text sits in its middle, and so does a name on its own.
    const middle = figure !== undefined || (chips.length === 0 && about.length === 0)
    const [x, anchor] = middle ? [at.x + w / 2, "middle"] : [left + SIZE.leafPadX, "start"]
    if (state.kind === "final") {
      // The layout leaves 6px over, half of it on each side of a name in the middle.
      const markX = left + SIZE.leafPadX + (middle ? 3 : 0) + SIZE.finalIcon / 2
      states.push(
        icon(finalTone(state.tags) === "errorFinal" ? "failed" : "final", markX, nameY, SIZE.finalIcon, color),
        text(markX + SIZE.finalIcon / 2 + 8, nameY, 20, color, state.key, "start", struck(state.id))
      )
    } else states.push(text(x, nameY, 20, color, state.key, anchor, struck(state.id)))
    about.forEach((line, i) => {
      const y = top + nameHeight + 4 + (i + 0.5) * SIZE.descriptionLine
      states.push(
        `<text x="${n(x)}" y="${n(y)}" text-anchor="${anchor}" dominant-baseline="central" font-size="13" fill="${color}" fill-opacity="0.9">${escape(line)}</text>`
      )
    })
    chips.forEach((chip, i) => {
      const chipX = left + SIZE.leafPadX
      const chipY = top + block - chipsHeight + i * (SIZE.chipHeight + SIZE.chipGap)
      const y = chipY + SIZE.chipHeight / 2
      states.push(
        `<rect x="${n(chipX)}" y="${n(chipY)}" width="${n(inner - SIZE.leafPadX * 2)}" height="${SIZE.chipHeight}" rx="${n(eventRadius)}" fill="var(--sc-canvas)" fill-opacity="0.7" stroke="var(--sc-node-border)" stroke-opacity="0.4"/>`,
        icon(chip.kind, chipX + 15, y, 14, "var(--sc-canvas-fg)", 2),
        `<text x="${n(chipX + 28)}" y="${n(y)}" dominant-baseline="central" font-family="${escape(MONO)}" font-size="12" fill="var(--sc-canvas-fg)" fill-opacity="0.85">${chip.kind}${chip.text === "" ? "" : ` <tspan font-weight="600">${escape(chip.text)}</tspan>`}</text>`
      )
    })
    states.push(...flags)
  }

  for (const flow of laidout.edges) {
    if (flow.data === undefined) continue
    const { edge, points, rings, apart, label } = flow.data
    const change = changeOf(edge.id)
    const ink = `var(--sc-${change ?? "edge"})`
    const dash = edge.inferred || change === "removed" ? ` stroke-dasharray="6 5"` : ""
    const reach = (end: "source" | "target", frame: Frame) =>
      markOf(rings[end], {
        active: frame.active.includes(edge[end]),
        apart: apart[end] || changeOf(edge[end]) !== undefined || options.colors?.has(edge[end]) === true,
        weight: weightOf(edge[end])
      })
    eachFrame(lines, (frame) => {
      const d = roundedPath(shorten(points, reach("source", frame), reach("target", frame)))
      return (
        `<path d="${d}" fill="none" stroke="var(--sc-casing)" stroke-width="6" stroke-linejoin="round"/>` +
        `<path d="${d}" fill="none" stroke="${ink}" stroke-width="${n(lineWidth + (change === undefined ? 0 : 1))}"${dash} marker-end="url(#${SCOPE}-arrow${change === undefined ? "" : `-${change}`})"/>`
      )
    })
    const guard = guardLabel(edge)
    const nameY = label.y + (guard === undefined ? label.height : SIZE.pillHeight) / 2
    // The branch number or icon leads the label, in the room the layout keeps for it.
    const kind = edge.branch === undefined ? EVENT_ICON.get(edge.kind) : undefined
    const lead = edge.branch !== undefined ? SIZE.diamond : kind === undefined ? 0 : SIZE.kindIcon
    const badgeX = label.x + SIZE.pillPadX + 3 + lead / 2
    pills.push(
      `<rect x="${n(label.x)}" y="${n(label.y)}" width="${n(label.width)}" height="${n(label.height)}" rx="${n(eventRadius)}" fill="var(--sc-pill)" stroke="${ink}" ${change === undefined ? `stroke-opacity="0.6"` : `stroke-width="2"`}${dash}/>`,
      ...(kind === undefined ? [] : [icon(kind, badgeX, nameY, lead, "var(--sc-pill-fg)")]),
      ...(edge.branch === undefined
        ? []
        : [
            `<rect x="${n(badgeX - 7)}" y="${n(nameY - 7)}" width="14" height="14" rx="3" transform="rotate(45 ${n(badgeX)} ${n(nameY)})" fill="var(--sc-pill-fg)"/>`,
            text(badgeX, nameY, 10, "var(--sc-pill)", String(edge.branch), "middle")
          ]),
      text(
        label.x + label.width / 2 + (lead === 0 ? 0 : lead / 2 + 3),
        nameY,
        14,
        "var(--sc-pill-fg)",
        eventName(edge),
        "middle",
        struck(edge.id) + (edge.kind === "always" ? ` font-style="italic"` : "")
      ),
      ...(guard === undefined
        ? []
        : [
            `<text x="${n(label.x + label.width / 2)}" y="${n(label.y + SIZE.pillHeight + 1)}" text-anchor="middle" dominant-baseline="central" font-family="${escape(MONO)}" font-size="11" fill="var(--sc-pill-fg)"${struck(edge.id)}>${escape(guard)}</text>`
          ])
    )
  }

  if (animated) {
    frames.forEach((frame, i) => {
      const caption = `c${i}`
      captions.push(
        `<text class="${caption}" x="0" y="${n(chartHeight + MARGIN / 2 + CAPTION / 2)}" dominant-baseline="central" font-size="15" font-weight="600" fill="var(--sc-canvas-fg)">Step ${i + 1} of ${frames.length}: ${escape(frame.caption)}</text>`
      )
      during(caption, (shown) => shown === frame)
    })
  }

  const body = [...parents, ...starts, ...lines, ...states, ...pills, ...captions].join("")
  // Everything the chart draws and animates: two traces that differ only in timing or in
  // which state is active when must not share keyframes on one page.
  const drawn = `${body} var(--sc-canvas) var(--sc-edge)`
  // The page's other scheme can't be read, so a themed chart keeps the one it was shown in.
  const colors =
    theme === undefined
      ? [vars(LIGHT, drawn), vars(DARK, drawn)]
      : [vars({ ...(theme.scheme === "dark" ? DARK : LIGHT), ...contrasting(theme.colors), ...theme.colors }, drawn)]
  const scope = `autoviz-${hash([body, ...css, ...motion, ...colors, options.title, stepMs].join("\n"))}`
  const content = body.replaceAll(SCOPE, scope)
  const style = [
    // light-dark() in a theme's value resolves to the scheme the chart was shown in.
    `#${scope}{${theme !== undefined ? `color-scheme:${theme.scheme};` : body.includes("light-dark(") ? "color-scheme:light dark;" : ""}${colors[0]};--cycle:${stepMs * frames.length}ms;font-family:${theme?.font ?? FONT}}`,
    ...(colors[1] === undefined ? [] : [`@media (prefers-color-scheme:dark){#${scope}{${colors[1]}}}`]),
    ...css.map((rule) => `#${scope} ${rule}`),
    // Readers who ask for less motion get the last frame, still.
    ...(motion.length > 0
      ? [
          `@media (prefers-reduced-motion:no-preference){${motion.map((rule) => (rule.startsWith("@") ? rule : `#${scope} ${rule}`)).join("")}}`
        ]
      : [])
  ]
    .join("")
    // Keyframe names are global to the page, unlike selectors under #scope: scope them too.
    .replaceAll(SCOPE, scope)

  const arrow = (name: string, color: string) =>
    `<marker id="${scope}-${name}" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M0 0.5L10 5L0 9.5z" fill="var(--sc-${color})"/></marker>`
  const changed = new Set(laidout.edges.flatMap((flow) => changeOf(flow.data?.edge.id ?? "") ?? []))
  const arrows = [arrow("arrow", "edge"), ...[...changed].map((change) => arrow(`arrow-${change}`, change))].join("")

  return [
    `<svg xmlns="http://www.w3.org/2000/svg" id="${scope}" viewBox="${-MARGIN} ${-MARGIN} ${n(width)} ${n(height)}" width="${n(width)}" height="${n(height)}" role="img" aria-labelledby="${scope}-title">`,
    `<title id="${scope}-title">${escape(options.title)}</title>`,
    // Text in an XML document: a font or colour the page names may hold either.
    `<style>${style.replaceAll("&", "&amp;").replaceAll("<", "&lt;")}</style>`,
    `<defs>${arrows}</defs>`,
    `<rect x="${-MARGIN}" y="${-MARGIN}" width="${n(width)}" height="${n(height)}" fill="var(--sc-canvas)"/>`,
    content,
    `</svg>`,
    ""
  ].join("\n")
}
