import { readFileSync } from "node:fs"

import { describe, expect, it } from "vitest"

import { FAMILY } from "./geometry"
import {
  DIM_OPACITY,
  PRESETS,
  presetCss,
  LINE_WIDTH,
  DARK,
  LIGHT,
  RADIUS,
  contrasting,
  readableOn,
  themeFrom
} from "./palette"

const css = readFileSync(new URL("../styles.css", import.meta.url), "utf8")
/** Each `--sc-x: var(--autoviz-x, <default>)` in the block `selector` opens. */
const declared = (selector: string) => {
  const start = css.indexOf(selector)
  const block = css.slice(start, css.indexOf("\n}", start))
  return Object.fromEntries(
    [...block.matchAll(/--sc-([\w-]+): var\(--autoviz-\1, (.+)\);/g)].map(([, token, value = ""]) => [
      token,
      // Text colours go through their automatic one first.
      /^var\(--sc-auto-[\w-]+, (.+)\)$/.exec(value)?.[1] ?? value
    ])
  )
}

const luminance = (hex: string) => {
  const [r = 0, g = 0, b = 0] = [1, 3, 5].map((i) => {
    const c = Number.parseInt(hex.slice(i, i + 2), 16) / 255
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
const contrast = (a: string, b: string) => {
  const [hi = 0, lo = 0] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (hi + 0.05) / (lo + 0.05)
}
/** `hex` as it shows at the dim opacity over `under`. */
const dimmedOn = (hex: string, under: string) =>
  `#${[1, 3, 5]
    .map((i) => {
      const [over, below] = [hex, under].map((colour) => Number.parseInt(colour.slice(i, i + 2), 16))
      return Math.round((over ?? 0) * DIM_OPACITY + (below ?? 0) * (1 - DIM_OPACITY))
        .toString(16)
        .padStart(2, "0")
    })
    .join("")}`

describe("the default palette", () => {
  it("is the one styles.css declares", () => {
    const {
      "event-radius": eventRadius,
      "group-radius": groupRadius,
      "line-width": lineWidth,
      "dim-opacity": dim,
      shadow,
      font,
      "font-mono": mono,
      ...light
    } = declared(":root,\n:host {")
    expect(light).toEqual(LIGHT)
    expect([groupRadius, lineWidth]).toEqual([`${RADIUS.group}px`, `${LINE_WIDTH}px`])
    expect([dim, shadow].every((value) => value !== undefined)).toBe(true)
    expect(css).toContain(`--sc-dim-opacity: var(--autoviz-dim-opacity, ${DIM_OPACITY});`)
    expect(eventRadius).toBe(`${RADIUS.event}px`)
    expect([font, mono]).toEqual([FAMILY.sans, FAMILY.mono])
    expect(css).toContain(`--sc-radius: min(var(--autoviz-radius, ${RADIUS.state}px), ${RADIUS.max}px);`)
    expect(declared("\n.dark {")).toEqual(DARK)
  })

  it.each([
    ["light", LIGHT],
    ["dark", DARK]
  ])("keeps %s text at 4.5:1 and lines at 3:1", (_, p) => {
    const text = [
      [p["node-fg"], p.node],
      [p["canvas-fg"], p.canvas],
      [p["pill-fg"], p.canvas],
      [p["active-fg"], p.active],
      [p.active, p.canvas],
      [p["final-fg"], p["final-fill"]],
      [p["error-final-fg"], p["error-final-fill"]],
      [p["warn-fg"], p["warn-fill"]],
      [p.warn, p.canvas],
      [p.inferred, p.canvas],
      [p.status, p.canvas]
    ] as const
    for (const [fg, bg] of text) expect(contrast(fg, bg), `${fg} on ${bg}`).toBeGreaterThanOrEqual(4.5)
    const lines = [p["node-border"], p.edge, p["final-border"], p["error-final-border"], p["warn-border"]]
    // Dimmed too: a state the machine is not in still has an outline a reader can see.
    for (const line of [...lines, p.added, p.removed])
      expect(contrast(dimmedOn(line, p.canvas), p.canvas), `${line} dimmed on ${p.canvas}`).toBeGreaterThanOrEqual(3)
  })
})

describe("contrasting", () => {
  it("gives text for each background a theme changes, unless the theme sets that text too", () => {
    expect(contrasting({ canvas: "cream" })).toEqual({
      "canvas-fg": readableOn("cream"),
      "pill-fg": readableOn("cream")
    })
    expect(contrasting({ pill: "navy", canvas: "cream" })["pill-fg"]).toBe(readableOn("navy"))
    expect(contrasting({ edge: "red" })).toEqual({})
  })

  it("is what styles.css does for a themed page", () => {
    expect(css).toContain(`--sc-auto-pill-fg: ${readableOn("var(--autoviz-pill, var(--autoviz-canvas))")};`)
    expect(css).toContain(`--sc-auto-active-fg: ${readableOn("var(--autoviz-active)")};`)
  })
})

describe("themeFrom", () => {
  const read = (set: Record<string, string>) => (property: string) => set[property] ?? ""

  it("is undefined when the page sets nothing", () => {
    expect(themeFrom(read({}), "light")).toBeUndefined()
  })

  it("reads colours and radii, and drops a value that could break out of the style element", () => {
    const set = { "--autoviz-active": " teal ", "--autoviz-node": "red}</style>", "--autoviz-radius": "4px" }
    expect(themeFrom(read(set), "dark")).toEqual({
      scheme: "dark",
      colors: { active: "teal" },
      radius: 4,
      eventRadius: undefined,
      font: undefined
    })
  })
})

describe("presets", () => {
  const looks = Object.entries(PRESETS).flatMap(([name, preset]) => [
    [`${name} light`, { ...LIGHT, ...preset.light }] as const,
    [`${name} dark`, { ...DARK, ...preset.dark }] as const
  ])

  it.each(looks)("%s keeps text at 4.5:1 and lines at 3:1, with the marks it leaves as they are", (_, p) => {
    const text = [
      [p["node-fg"], p.node],
      [p["canvas-fg"], p.canvas],
      [p["pill-fg"], p.canvas],
      [p["active-fg"], p.active],
      [p.active, p.canvas],
      [p.warn, p.canvas],
      [p.inferred, p.canvas],
      [p.status, p.canvas]
    ] as const
    for (const [fg, bg] of text) expect(contrast(fg, bg), `${fg} on ${bg}`).toBeGreaterThanOrEqual(4.5)
    const lines = [p["node-border"], p.edge, p["final-border"], p["error-final-border"], p["warn-border"]]
    for (const line of [...lines, p.added, p.removed])
      expect(contrast(dimmedOn(line, p.canvas), p.canvas), `${line} dimmed on ${p.canvas}`).toBeGreaterThanOrEqual(3)
    // Dimmed text holds 4.5:1 as well.
    for (const [fg, bg] of [
      [p["node-fg"], p.node],
      [p["canvas-fg"], p.canvas],
      [p["final-fg"], p["final-fill"]]
    ] as const)
      expect(contrast(dimmedOn(fg, bg), bg), `${fg} dimmed on ${bg}`).toBeGreaterThanOrEqual(4.5)
  })

  it("is CSS that gives both schemes in one value and still yields to the page", () => {
    const css = presetCss("paper")
    expect(css).toContain("--sc-canvas:var(--autoviz-canvas,light-dark(#faf6ee,#1a1510))")
    expect(css).toContain("--sc-node-fg:var(--autoviz-node-fg,var(--sc-auto-node-fg,light-dark(#2b2118,#f3eadc)))")
    // What follows from the seeds is worked out again, from the preset's.
    expect(css).toContain("--sc-pill:var(--autoviz-pill,var(--sc-canvas))")
    expect(css).toContain("--sc-radius:min(var(--autoviz-radius,6px),14px)")
    expect(presetCss("pine") + presetCss("nope") + presetCss(undefined)).toBe("")
  })
})
