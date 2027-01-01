import { describe, expect, it } from "vitest"
import { createMachine } from "xstate"

import { toMachineGraph } from "../machine/graph"

import { marksOn } from "./marks"

const graph = toMachineGraph(
  createMachine({
    id: "order",
    initial: "paying",
    states: {
      paying: { invoke: { src: "pay" }, after: { 500: { target: "failed" } }, on: { PAID: { target: "done" } } },
      done: { type: "final" },
      failed: { type: "final", tags: ["error"] }
    }
  }),
  undefined
)
const chart = { graph, laidout: { nodes: [], edges: [] }, counts: new Map(), changes: new Map() }

describe("marksOn", () => {
  it("lists only the marks the chart draws", () => {
    expect(marksOn({ ...chart, simulating: false })).toEqual(["initial", "final", "errorFinal", "invoke", "after"])
  })

  it("adds the simulation's, a diff's and the counts' marks when the chart has them", () => {
    const marks = marksOn({
      ...chart,
      simulating: true,
      counts: new Map([["e", 0]]),
      changes: new Map([["s", "added"]])
    })
    expect(marks.slice(0, 2)).toEqual(["active", "sendable"])
    expect(marks.slice(-2)).toEqual(["unused", "added"])
  })
})
