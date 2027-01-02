import { Effect } from "effect"
import { describe, expect, it } from "vitest"

import { evaluate } from "./evaluate"
import { toMachineGraph } from "./graph"

// As a reader pastes it: the graph reads the functions' source text, not their types.
const code = `import { createMachine } from "xstate"
declare function track(name: string): void
export const door = createMachine({
    id: "door",
    initial: "closed",
    context: { tries: 0 },
    states: {
      closed: {
        entry: function lock() {},
        exit: (_, enq) => {
          enq(() => track("opened"))
        },
        on: {
          OPEN: ({ context }) => {
            if (context.tries > 2) return { target: "jammed" }
            return { target: "open" }
          }
        }
      },
      open: { entry: () => {}, on: { CLOSE: { target: "closed" } } },
      jammed: {}
    }
  })
`
const graph = await Effect.runPromise(evaluate(code)).then((result) =>
  toMachineGraph(result.machines[0]!.machine, undefined)
)
const state = (key: string) => graph.root.children.find((child) => child.key === key)

describe("actions and guards on the graph", () => {
  it("names a state's entry and exit actions where the code gives a name", () => {
    expect(state("closed")).toMatchObject({ entry: ["lock"], exit: ["track"] })
    // An action with no name to read is still there.
    expect(state("open")).toMatchObject({ entry: [], exit: undefined })
    expect(state("jammed")).toMatchObject({ entry: undefined, exit: undefined })
  })

  it("gives each target of a transition function the condition it is taken under", () => {
    const guards = graph.edges.map((edge) => [edge.label, edge.target, edge.guard])
    expect(guards).toEqual([
      ["OPEN", "door.jammed", "context.tries > 2"],
      ["OPEN", "door.open", "else"],
      ["CLOSE", "door.closed", undefined]
    ])
  })
})
