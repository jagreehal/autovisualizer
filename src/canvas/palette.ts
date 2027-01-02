import { tintOutline } from "./figure"
import { FAMILY } from "./geometry"

import type { PAGE_TOKENS } from "./page-tokens"

/**
 * The chart's default colours, by token name. styles.css declares each as `--sc-<token>`, which a page overrides with
 * `--autoviz-<token>`; the SVG export carries the same values. palette.test.ts keeps the two in step.
 *
 * Tokens that follow from another are written in terms of it, so a theme can set only `canvas`, `node`, `node-border`,
 * `edge` and `active`. Text picks dark or light against a background the theme changed (see `contrasting`).
 */
const DERIVED = {
  "active-fill": "color-mix(in oklab, var(--sc-active) 12%, var(--sc-node))",
  grid: "color-mix(in oklab, var(--sc-edge) 18%, var(--sc-canvas))",
  casing: "var(--sc-canvas)",
  // The canvas itself: line casings, ring gaps and event labels inside a group match what is behind them.
  parent: "var(--sc-canvas)",
  // As strong as a dimmed line, so a group sits behind the arrows and keeps 3:1.
  "parent-border": "color-mix(in srgb, var(--sc-edge) 80%, var(--sc-canvas))",
  "parent-header": "transparent",
  header: "transparent",
  pill: "var(--sc-canvas)"
}

export const LIGHT = {
  canvas: "#f3f7f5",
  "canvas-fg": "#12302b",
  node: "#ffffff",
  "node-fg": "#12302b",
  "pill-fg": "#12302b",
  "node-border": "#2f5d54",
  edge: "#55786f",
  active: "#b0187f",
  "active-fg": "#ffffff",
  ...DERIVED,
  "final-fill": "#e6f3c9",
  "final-border": "#567e19",
  "final-fg": "#2b420a",
  "error-final-fill": "#ffe2d9",
  "error-final-border": "#c8401f",
  "error-final-fg": "#5c1605",
  added: "#4a7d12",
  removed: "#c8401f",
  warn: "#875600",
  "warn-fill": "#ffedb8",
  "warn-border": "#966700",
  "warn-fg": "#4a3200",
  inferred: "#96590a",
  status: "#4f6b64"
}
export type Token = keyof typeof LIGHT

export const DARK = {
  canvas: "#0d1a17",
  "canvas-fg": "#e6f2ed",
  node: "#17302a",
  "node-fg": "#e6f2ed",
  "pill-fg": "#e6f2ed",
  "node-border": "#6fa294",
  edge: "#6b9185",
  active: "#ff8fd2",
  "active-fg": "#3a0628",
  ...DERIVED,
  "final-fill": "#26360f",
  "final-border": "#86b13a",
  "final-fg": "#dcefb0",
  "error-final-fill": "#43190d",
  "error-final-border": "#e5714e",
  "error-final-fg": "#ffd9cc",
  added: "#86b13a",
  removed: "#f0805c",
  warn: "#f2b93b",
  "warn-fill": "#3d2c05",
  "warn-border": "#c99522",
  "warn-fg": "#ffe39a",
  inferred: "#dda24a",
  status: "#93b0a7",
  // More of the accent than in light, or the pink and the green it is mixed into cancel to grey.
  "active-fill": "color-mix(in oklab, var(--sc-active) 30%, var(--sc-node))"
} satisfies Record<Token, string>

/** Each text colour, and the backgrounds it sits on: the first one a theme sets decides it. */
export const TEXT_ON = {
  "canvas-fg": ["canvas"],
  "node-fg": ["node"],
  "pill-fg": ["pill", "canvas"],
  "active-fg": ["active"]
} as const satisfies Partial<Record<Token, ReadonlyArray<Token>>>

/** Near-black on a light `background`, near-white on a dark one, with a little of its hue. */
export const readableOn = (background: string) => `oklch(from ${background} clamp(0.24, (0.6 - l) * 1000, 0.95) 0.03 h)`

/** Text colours for the backgrounds `colors` changes and leaves without one, so a partial theme stays readable. */
export function contrasting(colors: ThemeColors) {
  const text: ThemeColors = {}
  for (const [fg, backgrounds] of Object.entries(TEXT_ON)) {
    const background = backgrounds.map((token) => colors[token]).find((value) => value !== undefined)
    if (background !== undefined && isToken(fg)) text[fg] = readableOn(background)
  }
  return text
}

/** Corner radii in px. A state's is capped at `max`, so lines and the start arrow still meet its outline. */
export const RADIUS = { state: 10, event: 5, max: 14, group: 14 } as const
/** How strong what the machine is not in stays, while it is stepped. Lines keep 3:1 against the canvas at this. */
export const DIM_OPACITY = 0.8
/** The weight of outlines and transition lines, in px. */
export const LINE_WIDTH = 1.5

/** The colours a theme sets, by token. */
export type ThemeColors = Partial<Record<Token, string>>

/** What a page changed with `--autoviz-*`, as an exported SVG needs it. */
export interface ChartTheme {
  /** The scheme the values were read in: a themed export keeps to it, since the page's other scheme can't be read. */
  readonly scheme: "light" | "dark"
  readonly colors: ThemeColors
  readonly radius?: number
  readonly eventRadius?: number
  readonly groupRadius?: number
  readonly lineWidth?: number
  /** The font family of the labels. */
  readonly font?: string
}

const isToken = (name: string): name is Token => name in LIGHT

/**
 * The theme in effect on `element`, or undefined when neither a preset nor the page changes the chart's look. What
 * the page sets with `--autoviz-*` lies over the preset, as it does on the chart.
 */
export function themeOn(
  element: Element,
  scheme: "light" | "dark",
  preset?: string,
  chart?: Element | null
): ChartTheme | undefined {
  const style = getComputedStyle(element)
  const page = themeFrom((name) => style.getPropertyValue(name), scheme)
  if (preset === "shadcn" && chart) {
    const shown = painted(chart)
    return { ...page, ...shown, scheme, colors: { ...page?.colors, ...shown.colors } }
  }
  const base = presetNamed(preset)
  if (base === undefined) return page
  const { radius, eventRadius, groupRadius, lineWidth } = base
  const sizes = { radius, eventRadius, groupRadius, lineWidth }
  const set = Object.fromEntries(Object.entries({ ...sizes, ...page }).filter(([, value]) => value !== undefined))
  return { ...sizes, ...set, scheme, colors: { ...base[scheme], ...page?.colors } }
}

/** `colors` with the page's `var()`s replaced by what they are on `chart`: an exported SVG has no page to read them from. */
export function resolved(colors: ReadonlyMap<string, string>, chart: Element | null): ReadonlyMap<string, string> {
  if (chart === null) return colors
  const probe = document.createElement("i")
  chart.append(probe)
  const style = getComputedStyle(probe)
  const shown = [...colors].map(([id, color]) => {
    if (!color.includes("var(")) return [id, color] as const
    probe.style.color = color
    return [id, style.color] as const
  })
  probe.remove()
  return new Map(shown)
}

/** The theme as `chart` shows it, resolved: an exported SVG has no page to read a site's tokens from. */
function painted(chart: Element) {
  const probe = document.createElement("i")
  chart.append(probe)
  const style = getComputedStyle(probe)
  const colors: ThemeColors = {}
  for (const token of SEEDS) {
    probe.style.color = `var(--sc-${token})`
    colors[token] = style.color
  }
  const px = (name: string) => {
    probe.style.borderRadius = `var(--sc-${name})`
    return Number.parseFloat(style.borderTopLeftRadius)
  }
  const sizes = { radius: px("radius"), eventRadius: px("event-radius"), groupRadius: px("group-radius") }
  probe.style.fontFamily = "var(--sc-font)"
  const font = /[<>{};]/.test(style.fontFamily) ? undefined : style.fontFamily
  probe.remove()
  return { colors, ...sizes, font }
}

export function themeFrom(read: (property: string) => string, scheme: "light" | "dark"): ChartTheme | undefined {
  const colors: ThemeColors = {}
  for (const token of Object.keys(LIGHT).filter(isToken)) {
    const value = read(`--autoviz-${token}`).trim()
    // The value lands in the SVG's <style>: nothing that could close the rule or the element.
    if (value !== "" && !/[<>{};]/.test(value)) colors[token] = value
  }
  const px = (property: string) => {
    const match = /^(\d*\.?\d+)(px)?$/.exec(read(property).trim())
    return match === null ? undefined : Number(match[1])
  }
  const radius = px("--autoviz-radius")
  const eventRadius = px("--autoviz-event-radius")
  const groupRadius = px("--autoviz-group-radius")
  const lineWidth = px("--autoviz-line-width")
  const family = read("--autoviz-font").trim()
  const font = family === "" || /[<>{};]/.test(family) ? undefined : family
  const sizes = { radius, eventRadius, groupRadius, lineWidth }
  if (
    Object.keys(colors).length === 0 &&
    Object.values(sizes).every((size) => size === undefined) &&
    font === undefined
  )
    return undefined
  return { scheme, colors, ...sizes, font }
}

/** The colours a preset gives one scheme: the seeds and the text on them. Everything else follows or keeps its default. */
interface PresetColors {
  readonly canvas: string
  readonly "canvas-fg": string
  readonly node: string
  readonly "node-fg": string
  readonly "pill-fg": string
  readonly "node-border": string
  readonly edge: string
  readonly active: string
  readonly "active-fg": string
}
const SEEDS = [
  "canvas",
  "canvas-fg",
  "node",
  "node-fg",
  "pill-fg",
  "node-border",
  "edge",
  "active",
  "active-fg"
] as const satisfies ReadonlyArray<keyof PresetColors>

export interface Preset {
  readonly light: PresetColors
  readonly dark: PresetColors
  readonly radius?: number
  readonly eventRadius?: number
  readonly groupRadius?: number
  readonly lineWidth?: number
}

const seeds = (
  canvas: string,
  node: string,
  text: string,
  outline: string,
  edge: string,
  active: string,
  onActive: string
): PresetColors => ({
  canvas,
  "canvas-fg": text,
  node,
  "node-fg": text,
  "pill-fg": text,
  "node-border": outline,
  edge,
  active,
  "active-fg": onActive
})

/**
 * Looks a chart can take by name, `preset="ink"`. Each is a whole look in both schemes; a page still changes any
 * part of one with `--autoviz-*`. The default look, pine, is the palette above.
 */
export const PRESETS = {
  /** Neutral greys with an ember accent: sits in any site without bringing a hue of its own. */
  ink: {
    light: seeds("#fafafa", "#ffffff", "#18181b", "#3f3f46", "#71717a", "#c2410c", "#ffffff"),
    dark: seeds("#0c0c0e", "#1c1c1f", "#f4f4f5", "#a1a1aa", "#8b8b94", "#fb923c", "#2a1000")
  },
  /** Warm paper and teal, with tighter corners: for long-form docs. */
  paper: {
    light: seeds("#faf6ee", "#fffdf8", "#2b2118", "#6b5640", "#826b52", "#0f766e", "#ffffff"),
    dark: seeds("#1a1510", "#2a221a", "#f3eadc", "#b59f82", "#a08a6e", "#5eead4", "#06302b"),
    radius: 6,
    eventRadius: 3,
    groupRadius: 8
  },
  /** A drafting sheet: navy lines, square corners, an amber accent. */
  blueprint: {
    light: seeds("#eef3fb", "#ffffff", "#0f1f3d", "#2c4a86", "#4f6797", "#b45309", "#ffffff"),
    dark: seeds("#0a1428", "#14264a", "#e3ecff", "#7f9fe0", "#6f8bc4", "#fbbf24", "#2b1a00"),
    radius: 2,
    eventRadius: 2,
    groupRadius: 2
  },
  /** Black and white with heavier lines, for projectors, print and readers who need more contrast. */
  contrast: {
    light: seeds("#ffffff", "#ffffff", "#000000", "#000000", "#1a1a1a", "#a3004f", "#ffffff"),
    dark: seeds("#000000", "#000000", "#ffffff", "#ffffff", "#e5e5e5", "#ffd400", "#000000"),
    lineWidth: 2
  },
  /** No hue at all: black, white and greys, with where the machine is in the strongest of them. */
  mono: {
    light: seeds("#f7f7f7", "#ffffff", "#111111", "#404040", "#737373", "#111111", "#ffffff"),
    dark: seeds("#0a0a0a", "#171717", "#f5f5f5", "#a3a3a3", "#8a8a8a", "#f5f5f5", "#0a0a0a")
  },
  /** Violet-tinted neutrals with a rose accent. */
  dusk: {
    light: seeds("#f6f4fb", "#ffffff", "#211a3a", "#4b3f7a", "#6f659a", "#be3455", "#ffffff"),
    dark: seeds("#14111f", "#211c33", "#ece8fa", "#a99fd6", "#8d84b8", "#ff8fa3", "#3a0712")
  },
  /** Cool sea blues with a violet accent. */
  ocean: {
    light: seeds("#f0f8fa", "#ffffff", "#0b2a33", "#1f5f70", "#477684", "#6d28d9", "#ffffff"),
    dark: seeds("#071a20", "#0f2a33", "#e0f4f8", "#7fc4d4", "#6aa3b0", "#c4b5fd", "#1e0a4a")
  },
  /** Soft rose neutrals with an indigo accent. */
  rose: {
    light: seeds("#fcf5f6", "#ffffff", "#3a1720", "#8a4456", "#996170", "#3730a3", "#ffffff"),
    dark: seeds("#1c0f13", "#2b171d", "#fbe8ec", "#d69aaa", "#b38290", "#a5b4fc", "#11104a")
  }
} as const satisfies Record<string, Preset>

/**
 * `preset="shadcn"`: the page's own shadcn/ui theme. Its tokens are for cards and buttons, where the faintest border
 * will do, so what has to be seen against the chart (lines, outlines, the accent) is taken darker on a light page and
 * lighter on a dark one where it needs to be. A token the page doesn't have falls back to the default look's.
 */
function shadcnCss(): string {
  const page = (name: (typeof PAGE_TOKENS)[number], token: Token) =>
    `var(--autoviz-page-${name},light-dark(${LIGHT[token]},${DARK[token]}))`
  const canvas = page("background", "canvas")
  const text = page("foreground", "canvas-fg")
  const quiet = page("muted-foreground", "edge")
  const tokens = {
    canvas,
    "canvas-fg": text,
    node: page("card", "node"),
    "node-fg": page("card-foreground", "node-fg"),
    "pill-fg": text,
    "node-border": tintOutline(quiet),
    edge: tintOutline(quiet),
    // Text sits on this one.
    active: tintOutline(page("primary", "active"), 0.5, 0.7),
    "active-fg": readableOn("var(--sc-active)"),
    ...DERIVED,
    "active-fill": `light-dark(${DERIVED["active-fill"]},${DARK["active-fill"]})`
  } satisfies ThemeColors
  const radius = `var(--autoviz-page-radius,${RADIUS.state}px)`
  const chrome = {
    background: canvas,
    foreground: text,
    popover: canvas,
    "popover-foreground": text,
    "muted-foreground": `color-mix(in oklab,${text} 80%,${canvas})`,
    accent: `color-mix(in oklab,${text} 10%,${canvas})`
  }
  return [
    ...Object.entries(tokens).map(([token, value]) => `--sc-${token}:var(--autoviz-${token},${value})`),
    ...Object.entries(chrome).map(([token, value]) => `--${token}:var(--autoviz-${token},${value})`),
    `--sc-radius:min(var(--autoviz-radius,${radius}),${RADIUS.max}px)`,
    `--sc-event-radius:var(--autoviz-event-radius,min(${radius},${RADIUS.event}px))`,
    `--sc-group-radius:var(--autoviz-group-radius,min(${radius},${RADIUS.group}px))`,
    `--radius:var(--autoviz-chrome-radius,min(${radius},12px))`,
    // Any background a site has: a greyer one leaves dimmed lines less to lose.
    "--sc-dim-opacity:var(--autoviz-dim-opacity,0.9)",
    `--sc-font:var(--autoviz-font,var(--autoviz-page-font-sans,${FAMILY.sans}))`
  ].join(";")
}

const presetNamed = (name: string | undefined): Preset | undefined =>
  Object.entries(PRESETS).find(([preset]) => preset === name)?.[1]

/**
 * A preset as CSS for the chart's own roots (`[data-preset]`). It redeclares the chart's tokens there, each still
 * yielding to the page's `--autoviz-*`, and the tokens that follow from them, which were worked out from the
 * defaults higher up. One value carries both schemes, and the chart's `color-scheme` picks.
 */
export function presetCss(name: string | undefined): string {
  // Twice, to outweigh the .dark rule that declares the same tokens on the same element.
  const on = `[data-preset="${name}"][data-preset]`
  if (name === "shadcn") return `${on}{${shadcnCss()}}`
  const preset = presetNamed(name)
  if (preset === undefined) return ""
  const auto = new Set<string>(Object.keys(TEXT_ON))
  const colors = SEEDS.map((token) => {
    const both = `light-dark(${preset.light[token]},${preset.dark[token]})`
    return `--sc-${token}:var(--autoviz-${token},${auto.has(token) ? `var(--sc-auto-${token},${both})` : both})`
  })
  const derived = Object.entries({
    ...DERIVED,
    "active-fill": `light-dark(${DERIVED["active-fill"]},${DARK["active-fill"]})`
  }).map(([token, value]) => `--sc-${token}:var(--autoviz-${token},${value})`)
  const sizes = [
    preset.radius === undefined ? [] : [`--sc-radius:min(var(--autoviz-radius,${preset.radius}px),${RADIUS.max}px)`],
    preset.eventRadius === undefined ? [] : [`--sc-event-radius:var(--autoviz-event-radius,${preset.eventRadius}px)`],
    preset.groupRadius === undefined ? [] : [`--sc-group-radius:var(--autoviz-group-radius,${preset.groupRadius}px)`],
    preset.lineWidth === undefined ? [] : [`--sc-line-width:var(--autoviz-line-width,${preset.lineWidth}px)`]
  ].flat()
  return `${on}{${[...colors, ...derived, ...sizes].join(";")}}`
}
