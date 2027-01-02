import { describe, expect, it } from "vitest"

import {
  FIGURES,
  figureOf,
  figureSize,
  lineEnd,
  markReach,
  outlineInset,
  outlinePath,
  ringReach,
  tagColor
} from "./figure"

describe("figureOf", () => {
  it("reads only namespaced, known shapes", () => {
    expect(figureOf([])).toBeUndefined()
    expect(figureOf(["step", "end", "condition", "error"])).toBeUndefined()
    expect(figureOf(["shape:blob"])).toBeUndefined()
    expect(figureOf(["error", "shape:diamond"])).toBe("diamond")
    expect(figureOf(["shape:circle", "shape:diamond"])).toBe("circle")
  })
})

describe("tagColor", () => {
  it("accepts hex and named colours, rejects anything that could escape markup", () => {
    expect(tagColor(["color:#6b71a8"])).toBe("#6b71a8")
    expect(tagColor(["color:purple"])).toBe("purple")
    expect(tagColor(["color:red;background:url(x)"])).toBeUndefined()
    expect(tagColor(['color:red"/><script>'])).toBeUndefined()
    expect(tagColor(["purple"])).toBeUndefined()
  })
})

describe("figureSize", () => {
  // A wide label with a description: the case where a fixed scale let text cross the outline.
  const [cw, ch] = [260, 110]
  // The content's top-right corner, relative to the box's centre; the others mirror it.
  const corner = (box: { width: number; height: number }) => ({
    x: cw / 2,
    y: ch / 2,
    halfW: box.width / 2,
    halfH: box.height / 2
  })

  it("leaves boxes and unshaped states at their content size", () => {
    for (const figure of [undefined, "rect", "rounded", "stadium", "subroutine"] as const)
      expect(figureSize(figure, cw, ch)).toEqual({ width: cw, height: ch })
  })

  it("draws circles round, with the content's corners inside", () => {
    const box = figureSize("circle", cw, ch)
    expect(box.width).toBe(box.height)
    const { x, y, halfW } = corner(box)
    expect(Math.hypot(x, y)).toBeLessThanOrEqual(halfW + 1e-9)
  })

  it("keeps the content's corners inside a diamond", () => {
    const { x, y, halfW, halfH } = corner(figureSize("diamond", cw, ch))
    expect(x / halfW + y / halfH).toBeLessThanOrEqual(1 + 1e-9)
  })

  it("keeps the content inside the slanted sides", () => {
    // At the top and bottom edges, where the slants come in furthest.
    const hexagon = figureSize("hexagon", cw, ch)
    expect(hexagon.width * 0.6).toBeGreaterThanOrEqual(cw - 1e-9)
    for (const figure of ["trapezoid", "parallelogram"] as const)
      expect(figureSize(figure, cw, ch).width * 0.7).toBeGreaterThanOrEqual(cw - 1e-9)
  })

  it("keeps the content clear of a cylinder's rims", () => {
    const box = figureSize("cylinder", cw, ch)
    // The top rim's front dips 2 × 10px in; content centred starts below it.
    expect((box.height - ch) / 2).toBeGreaterThanOrEqual(20)
  })
})

describe("outlinePath", () => {
  it("draws polygons inside the box", () => {
    expect(outlinePath("diamond", 0, 0, 100, 40)).toBe("M50 0 L100 20 L50 40 L0 20 Z")
    expect(outlinePath("trapezoid", 0, 0, 100, 40)).toBe("M15 0 L85 0 L100 40 L0 40 Z")
  })

  it("draws every shape as a closed path with finite numbers", () => {
    for (const figure of FIGURES) {
      const d = outlinePath(figure, 10, 20, 120, 50)
      expect(d.startsWith("M")).toBe(true)
      expect(d).toContain("Z")
      expect(d).not.toMatch(/NaN|Infinity/)
    }
  })
})

describe("outlineInset", () => {
  it("measures from each side of the box to a sloped outline", () => {
    expect(outlineInset("diamond", "bottom", 50, 100, 40)).toBe(0)
    expect(outlineInset("diamond", "bottom", 25, 100, 40)).toBe(10)
    expect(outlineInset("diamond", "left", 10, 100, 40)).toBe(25)
    expect(outlineInset("hexagon", "top", 50, 100, 40)).toBe(0)
    expect(outlineInset("hexagon", "right", 0, 100, 40)).toBeCloseTo(20)
    expect(outlineInset("parallelogram", "left", 0, 100, 40)).toBeCloseTo(15)
    expect(outlineInset("parallelogram", "left", 40, 100, 40)).toBe(0)
    expect(outlineInset("trapezoid", "bottom", 5, 100, 40)).toBe(0)
  })

  it("measures rounded sides", () => {
    expect(outlineInset("circle", "top", 50, 100, 100)).toBe(0)
    expect(outlineInset("circle", "top", 20, 100, 100)).toBeCloseTo(10)
    expect(outlineInset("cylinder", "bottom", 0, 100, 80)).toBeCloseTo(10)
    expect(outlineInset("stadium", "left", 0, 100, 40)).toBeCloseTo(20)
    expect(outlineInset("rounded", "top", 50, 100, 40)).toBe(0)
  })

  it("stays inside the box for every shape, side and place", () => {
    for (const figure of FIGURES)
      for (const side of ["top", "right", "bottom", "left"] as const)
        for (let at = 0; at <= 50; at += 5) {
          const inset = outlineInset(figure, side, at, 120, 50)
          expect(inset).toBeGreaterThanOrEqual(0)
          expect(inset).toBeLessThanOrEqual(side === "top" || side === "bottom" ? 50 : 120)
        }
  })
})

describe("lineEnd", () => {
  const box = { x: 10, y: 20, width: 100, height: 40 }

  it("carries a line straight on to the outline", () => {
    expect(lineEnd("diamond", box, { x: 35, y: 60 }).point).toEqual({ x: 35, y: 50 })
    expect(lineEnd("diamond", box, { x: 110, y: 30 }).point).toEqual({ x: 85, y: 30 })
  })

  it("leaves a plain box's line where it is, and one that ends inside the box", () => {
    expect(lineEnd(undefined, box, { x: 35, y: 60 })).toEqual({ point: { x: 35, y: 60 }, ring: 3 })
    expect(lineEnd("diamond", box, { x: 50, y: 40 })).toEqual({ point: { x: 50, y: 40 }, ring: 0 })
  })

  it("reaches further out where the outline slopes, to stay level with the ring", () => {
    // A 45 degree side: the ring 3px off it is 3 * sqrt(2) away, measured straight down.
    expect(ringReach("diamond", "bottom", 25, 100, 100)).toBeCloseTo(3 * Math.SQRT2, 1)
    // At the corner, the ring's round join; just beside it, the same circle.
    expect(ringReach("diamond", "bottom", 50, 100, 100)).toBeCloseTo(3)
    expect(ringReach("diamond", "bottom", 48, 100, 100)).toBeCloseTo(Math.sqrt(9 - 4) + 2, 1)
  })
})

it("stops a line outside the outermost mark around a state", () => {
  const ring = ringReach(undefined, "left", 20, 100, 40)
  const at = (active: boolean, selected: boolean, apart = false) => markReach(ring, { active, selected, apart })
  expect(at(false, false)).toBe(0)
  expect(at(true, false)).toBeCloseTo(3)
  expect(at(true, false, true)).toBeCloseTo(4.5)
  // Dashes 2px wide: 2px out, or 6px out around a ring.
  expect(at(false, true)).toBeCloseTo(4)
  expect(at(true, true)).toBeCloseTo(8)
})
