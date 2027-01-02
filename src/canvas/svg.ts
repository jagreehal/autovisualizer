/**
 * The chart as one self-contained SVG, for places that can't run JavaScript: a README, a pull
 * request, an issue. Several frames make it an animation that steps through them with CSS alone.
 * Pure and deterministic: the same chart and frames always give the same bytes.
 */
import { RING, figureOf, outlinePath, tagColor, tintOutline } from "./figure"
import { finalTone } from "./final-tone"
import { eventName, chipLabel, chipsOf, guardLabel, SIZE, shorten } from "./geometry"
import { DARK, LIGHT, LINE_WIDTH, RADIUS, contrasting } from "./palette"

import type { Change } from "./diff"
import type { Laidout, Point } from "./layout"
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
}

const FONT = `Geist, "Geist Variable", ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif`
const MARGIN = 24
/** Stands in for the scope id until the content it's hashed from is complete. */
const SCOPE = "\u0000scope"
const CAPTION = 44

/** A final state's tone, as its tokens name it. */
const FINAL_TOKEN = { final: "final", errorFinal: "error-final" } as const

const n = (value: number) => String(Math.round(value * 10) / 10)
const escape = (text: string) =>
  text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;")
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

function path(points: ReadonlyArray<Point>): string {
  return points.map((point, i) => `${i === 0 ? "M" : "L"}${n(point.x)} ${n(point.y)}`).join(" ")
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
  const changeOf = (id: string) => options.changes?.get(id)
  const struck = (id: string) => (changeOf(id) === "removed" ? ` text-decoration="line-through"` : "")
  const text = (x: number, y: number, size: number, fill: string, value: string, anchor = "start", extra = "") =>
    `<text x="${n(x)}" y="${n(y)}"${anchor === "start" ? "" : ` text-anchor="${anchor}"`} dominant-baseline="central" font-size="${size}" font-weight="600" fill="${fill}"${extra}>${escape(value)}</text>`

  for (const node of laidout.nodes) {
    const { state, machineId, isRoot, isRegion, isUnreachable } = node.data
    const at = origin.get(node.id) ?? { x: 0, y: 0 }
    const w = node.width ?? 0
    const h = node.height ?? 0
    const box = `x="${n(at.x)}" y="${n(at.y)}" width="${n(w)}" height="${n(h)}"`
    if (state.children.length > 0) {
      const header = SIZE.headerHeight
      if (isRoot) {
        // Clear by default, so drawn only when the theme fills it.
        if (theme?.colors.header !== undefined)
          parents.push(
            `<rect x="${n(at.x)}" y="${n(at.y)}" width="${n(w)}" height="${header}" rx="6" fill="var(--sc-header)"/>`
          )
      } else {
        const change = changeOf(state.id)
        const dash = isRegion || change === "removed" ? ` stroke-dasharray="6 5"` : ""
        parents.push(
          `<rect ${box} rx="${n(groupRadius)}" fill="var(--sc-parent)" stroke="var(--sc-${change ?? "parent-border"})" stroke-width="${n(lineWidth)}"${dash}/>`
        )
        if (theme?.colors["parent-header"] !== undefined)
          parents.push(
            `<path d="M${n(at.x)} ${n(at.y + header)}v${14 - header}a14 14 0 0 1 14 -14h${n(w - 28)}a14 14 0 0 1 14 14v${header - 14}z" fill="var(--sc-parent-header)"/>`
          )
      }
      parents.push(
        text(at.x + 16, at.y + header / 2, 16, "var(--sc-canvas-fg)", state.key || machineId, "start", struck(state.id))
      )
      continue
    }
    const tone = isUnreachable ? "warn" : state.kind === "final" ? FINAL_TOKEN[finalTone(state.tags)] : undefined
    // A `color:` tag washes the state like the editor's tint; validated, so safe in an attribute.
    const wash = isUnreachable ? undefined : tagColor(state.tags)
    const fill = wash
      ? `color-mix(in oklab, ${wash} 18%, var(--sc-canvas))`
      : tone
        ? `var(--sc-${tone}-fill)`
        : "var(--sc-node)"
    const change = changeOf(state.id)
    const dash = change === "removed" ? ` stroke-dasharray="6 5"` : ""
    const stroke = change
      ? `var(--sc-${change})`
      : wash
        ? tintOutline(wash)
        : tone
          ? `var(--sc-${tone}-border)`
          : "var(--sc-node-border)"
    const color = tone && !wash ? `var(--sc-${tone}-fg)` : "var(--sc-node-fg)"
    const figure = figureOf(state.tags)
    // The active mark, shown in the frames the state is active: the outline stroked wide behind the state.
    const isActive = (frame: Frame) => frame.active.includes(state.id)
    const outline =
      figure === undefined ? `<rect ${box} rx="${n(radius)}"` : `<path d="${outlinePath(figure, at.x, at.y, w, h)}"`
    const ring = frames.some(isActive) ? `r${css.length}` : undefined
    if (ring !== undefined) {
      states.push(
        `<g class="${ring}" fill="none" stroke-linejoin="round">`,
        // Measured from the outside of the state's own line, half of which lies outside its box here.
        ...(wash === undefined && tone === undefined && change === undefined
          ? [`${outline} stroke="var(--sc-active)" stroke-width="${n(2 * RING.width + lineWidth)}"/>`]
          : [
              `${outline} stroke="var(--sc-active)" stroke-width="${n(2 * RING.reach + lineWidth)}"/>`,
              `${outline} stroke="var(--sc-canvas)" stroke-width="${n(2 * RING.gap + lineWidth)}"/>`
            ]),
        `</g>`
      )
      during(ring, isActive)
    }
    states.push(`${outline} fill="${fill}" stroke="${stroke}" stroke-width="${n(lineWidth)}"${dash}/>`)
    // A state with no colour of its own takes the accent's wash while it is active.
    if (ring !== undefined && wash === undefined && tone === undefined)
      states.push(
        `${outline} class="${ring}" fill="var(--sc-active-fill)" stroke="var(--sc-${change ?? "active"})" stroke-width="${n(lineWidth)}"${dash}/>`
      )
    // Content sits in the box the layout measured, centred inside a shape's padded one.
    const content = node.data.content ?? { width: w, height: h }
    const left = at.x + (w - content.width) / 2
    const top = at.y + (h - content.height) / 2
    const inner = content.width
    // The name sits in the top row when invoke chips fill the rows below it.
    const chips = chipsOf(state)
    const nameY = chips.length > 0 ? top + SIZE.leafHeight / 2 : at.y + h / 2
    if (state.kind === "final") {
      // The final-state mark: a ring with a dot, before the name.
      const cx = left + SIZE.leafPadX + SIZE.finalIcon / 2
      states.push(
        `<circle cx="${n(cx)}" cy="${n(nameY)}" r="7.5" fill="none" stroke="${color}" stroke-width="2.5"/>`,
        `<circle cx="${n(cx)}" cy="${n(nameY)}" r="2.5" fill="${color}"/>`,
        text(cx + SIZE.finalIcon / 2 + 8, nameY, 20, color, state.key, "start", struck(state.id))
      )
    } else if (chips.length > 0) {
      states.push(text(left + SIZE.leafPadX, nameY, 20, color, state.key, "start", struck(state.id)))
    } else {
      states.push(text(at.x + w / 2, nameY, 20, color, state.key, "middle", struck(state.id)))
    }
    chips.forEach((chip, i) => {
      const chipY = top + SIZE.leafHeight - 6 + i * (SIZE.chipHeight + SIZE.chipGap)
      states.push(
        `<rect x="${n(left + SIZE.leafPadX)}" y="${n(chipY)}" width="${n(inner - SIZE.leafPadX * 2)}" height="${SIZE.chipHeight}" rx="5" fill="var(--sc-canvas)" stroke="var(--sc-node-border)" stroke-opacity="0.4"/>`,
        `<text x="${n(left + SIZE.leafPadX + 8)}" y="${n(chipY + SIZE.chipHeight / 2)}" dominant-baseline="central" font-family="ui-monospace, monospace" font-size="12" fill="var(--sc-canvas-fg)" fill-opacity="0.85">${escape(chipLabel(chip))}</text>`
      )
    })
  }

  for (const flow of laidout.edges) {
    if (flow.data === undefined) continue
    const { edge, points, rings, apart, label } = flow.data
    const change = changeOf(edge.id)
    const ink = `var(--sc-${change ?? "edge"})`
    const dash = edge.inferred || change === "removed" ? ` stroke-dasharray="6 5"` : ""
    // The line stops at an active state's ring, so it is drawn once for each length the frames need.
    const reach = (end: "source" | "target", frame: Frame) => {
      if (!frame.active.includes(edge[end])) return 0
      const ring = apart[end] || changeOf(edge[end]) !== undefined ? RING.reach : RING.width
      return (rings[end] * (ring + lineWidth / 2)) / RING.width
    }
    const routeIn = (frame: Frame) => path(shorten(points, reach("source", frame), reach("target", frame)))
    const routes = [...new Set(frames.map(routeIn))]
    for (const d of routes) {
      const line = [
        `<path d="${d}" fill="none" stroke="var(--sc-casing)" stroke-width="6" stroke-linejoin="round"/>`,
        `<path d="${d}" fill="none" stroke="${ink}" stroke-width="${n(lineWidth + 0.5)}"${dash} marker-end="url(#${SCOPE}-arrow${change === undefined ? "" : `-${change}`})"/>`
      ]
      if (routes.length === 1) lines.push(...line)
      else {
        const name = `l${css.length}`
        lines.push(`<g class="${name}">`, ...line, `</g>`)
        during(name, (frame) => routeIn(frame) === d)
      }
    }
    const guard = guardLabel(edge)
    const nameY = label.y + (guard === undefined ? label.height : SIZE.pillHeight) / 2
    // The branch number leads the label, in the room the layout keeps for it.
    const badgeX = label.x + SIZE.pillPadX + SIZE.diamond / 2
    pills.push(
      `<rect x="${n(label.x)}" y="${n(label.y)}" width="${n(label.width)}" height="${n(label.height)}" rx="${n(eventRadius)}" fill="var(--sc-pill)" stroke="${ink}" stroke-opacity="${change === undefined ? 0.6 : 1}"${dash}/>`,
      ...(edge.branch === undefined
        ? []
        : [
            `<rect x="${n(badgeX - 7)}" y="${n(nameY - 7)}" width="14" height="14" rx="3" transform="rotate(45 ${n(badgeX)} ${n(nameY)})" fill="var(--sc-pill-fg)"/>`,
            text(badgeX, nameY, 10, "var(--sc-pill)", String(edge.branch), "middle")
          ]),
      text(
        label.x + label.width / 2 + (edge.branch === undefined ? 0 : SIZE.diamond / 2 + 3),
        nameY,
        14,
        "var(--sc-pill-fg)",
        eventName(edge),
        "middle",
        struck(edge.id)
      ),
      ...(guard === undefined
        ? []
        : [
            `<text x="${n(label.x + label.width / 2)}" y="${n(label.y + SIZE.pillHeight + 1)}" text-anchor="middle" dominant-baseline="central" font-family="ui-monospace, monospace" font-size="11" fill="var(--sc-pill-fg)" fill-opacity="0.75"${struck(edge.id)}>${escape(guard)}</text>`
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

  const body = [...parents, ...lines, ...states, ...pills, ...captions].join("")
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
