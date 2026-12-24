import { describe, expect, it } from "vitest"

import { fitScale, openingView, openingZoom, parseSize, roomier } from "./geometry"

const inset = { x: 32, top: 32, bottom: 84 }

describe("roomier", () => {
  // A six-step chain, each step with an error exit.
  const right = { width: 2600, height: 420 }
  const down = { width: 760, height: 1250 }

  it("lays a long chain out top to bottom in a wide column that can grow tall", () => {
    expect(roomier(right, down, { width: 1100, height: 720 }, inset, 1.5)).toBe("DOWN")
  })

  it("keeps it left to right in a short, wide box", () => {
    expect(roomier(right, down, { width: 1600, height: 360 }, inset, 1.5)).toBe("RIGHT")
  })

  it("prefers right when both fit at the zoom cap, as a small machine does", () => {
    const small = { width: 300, height: 120 }
    expect(fitScale(small, { width: 1100, height: 720 }, inset, 1.5)).toBe(1.5)
    expect(roomier(small, { width: 140, height: 260 }, { width: 1100, height: 720 }, inset, 1.5)).toBe("RIGHT")
  })
})

describe("parseSize", () => {
  it("reads fit, a zoom or a percentage, and leaves the rest to the default", () => {
    expect(parseSize("fit")).toBe("fit")
    expect(parseSize("0.8")).toBe(0.8)
    expect(parseSize("150%")).toBe(1.5)
    expect(parseSize("9")).toBe(2.5)
    for (const raw of [undefined, "", "0", "-1", "large"]) expect(parseSize(raw)).toBeUndefined()
  })
})

describe("openingZoom", () => {
  // 1000 x 600 of room inside the inset.
  const area = { width: 1064, height: 716 }
  const zoom = (width: number, height: number, size?: "fit" | number) =>
    openingZoom({ width, height }, area, inset, 1.5, size)

  it("holds a readable zoom while most of the chart shows, and shows all of it past that", () => {
    expect(zoom(2000, 400)).toBe(0.6)
    expect(zoom(4000, 400)).toBe(0.25)
    // Each side alone shows 70%, both together only half.
    expect(zoom(2380, 1428)).toBeCloseTo(0.42)
  })

  it("fits the whole chart, past the usual minimum", () => {
    expect(zoom(2000, 400, "fit")).toBe(0.5)
    expect(zoom(20000, 400, "fit")).toBe(0.05)
    expect(zoom(20000, 400)).toBe(0.1)
  })

  it("fits the whole chart when the required zoom is below one percent", () => {
    expect(zoom(200000, 400, "fit")).toBe(0.005)
  })

  it("opens at a fixed zoom whatever the chart's size", () => {
    expect(zoom(4000, 400, 0.8)).toBe(0.8)
    expect(zoom(100, 100, 0.8)).toBe(0.8)
  })

  it("shows the start of a chart that overflows, and centres one that fits", () => {
    expect(openingView({ x: 10, y: 0, width: 2000, height: 400 }, area, inset, 1)).toEqual({ x: 22, y: 132, zoom: 1 })
  })
})
