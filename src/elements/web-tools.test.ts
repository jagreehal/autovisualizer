import { describe, expect, it } from "vitest"
import { createMachine } from "xstate"

import { toMachineGraph } from "../machine/graph"
import { start, view } from "../machine/simulate"

import { reportOf } from "./web-tools"

const machine = createMachine({
  id: "lamp",
  initial: "off",
  states: { off: { on: { TOGGLE: { target: "on" } } }, on: { on: { TOGGLE: { target: "off" } } } }
})

describe("reportOf", () => {
  it("says where the machine is, what it accepts and every transition", () => {
    const report = reportOf(toMachineGraph(machine, undefined), view(start(machine, {}), true))
    expect(report).toEqual({
      machine: "lamp",
      active: ["lamp", "lamp.off"],
      accepts: ["TOGGLE"],
      context: {},
      done: false,
      transitions: [
        { from: "lamp.off", event: "TOGGLE", to: "lamp.on" },
        { from: "lamp.on", event: "TOGGLE", to: "lamp.off" }
      ]
    })
  })
})
