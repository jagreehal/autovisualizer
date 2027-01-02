import { Effect } from "effect"
import { describe, expect, it } from "vitest"
import { createMachine } from "xstate"

import { toMachineGraph } from "../machine/graph"
import { drawDefinition } from "../machine/in-page"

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
const chart = { graph, laidout: { nodes: [], edges: [] }, counts: new Map(), changes: new Map(), details: new Map() }

describe("marksOn", () => {
  it("lists only the marks the chart draws", () => {
    expect(marksOn({ ...chart, simulating: false })).toEqual(["initial", "final", "errorFinal", "invoke", "after"])
  })

  it("omits the clock when branch numbers replace every timer icon", async () => {
    const definition = {
      id: "retry",
      initial: "waiting",
      states: {
        waiting: {
          after: {
            500: [{ guard: { type: "canRetry" }, target: "retrying" }, { target: "retrying" }]
          }
        },
        retrying: {}
      }
    }
    const timed = await Effect.runPromise(drawDefinition(JSON.stringify(definition)))
    expect(timed.edges.map((edge) => edge.branch)).toEqual([1, 2])
    const marks = marksOn({ ...chart, graph: timed, simulating: false })
    expect(marks).toContain("branch")
    expect(marks).not.toContain("after")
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
