import { Effect } from "effect"
import { describe, expect, it } from "vitest"

import { evaluate } from "./evaluate"
import { toMachineGraph } from "./graph"
import { drawDefinition } from "./in-page"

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

  const branchesOf = async (PAY: ReadonlyArray<object>) => {
    const definition = {
      initial: "cart",
      states: {
        cart: { on: { PAY } },
        paid: {},
        both: {
          type: "parallel",
          states: { a: { initial: "x", states: { x: {} } }, b: { initial: "y", states: { y: {} } } }
        }
      }
    }
    const { edges } = await Effect.runPromise(drawDefinition(JSON.stringify(definition)))
    return edges.map(({ target, guard, branch }) => [target, guard, branch])
  }
  const byCard = { type: "customerHasCompletedAuthenticationByCard" }
  const byBank = { type: "customerHasCompletedAuthenticationByBank" }

  it("reads and numbers each guard of an event when the choices match different payloads", async () => {
    const definition = {
      id: "payment",
      initial: "cart",
      states: {
        cart: {
          on: {
            PAY: [
              { matches: { method: "card" }, guard: byCard, target: "paid" },
              { matches: { method: "bank" }, guard: byBank, target: "paid" }
            ]
          }
        },
        paid: {}
      }
    }
    const { edges } = await Effect.runPromise(drawDefinition(JSON.stringify(definition)))
    expect(edges.map(({ eventJson, guard, branch }) => [eventJson, guard, branch])).toEqual([
      ['{"type":"PAY","method":"card"}', byCard.type, 1],
      ['{"type":"PAY","method":"bank"}', byBank.type, 2]
    ])
  })

  it("gives every kind of transition its own guard", async () => {
    const choices = (name: string) => ["1", "2"].map((n) => ({ target: "paid", guard: { type: `${name} ${n}` } }))
    const definition = {
      id: "payment",
      initial: "cart",
      states: {
        cart: {
          always: choices("always"),
          after: { 10: choices("after 10"), 20: choices("after 20") },
          on: { PAY: choices("PAY"), "*": choices("any") },
          invoke: ["card", "bank"].map((id) => ({
            id,
            src: "authenticate",
            onDone: choices(`${id} done`),
            onError: choices(`${id} failed`)
          }))
        },
        paid: {}
      }
    }
    const { edges } = await Effect.runPromise(drawDefinition(JSON.stringify(definition)))
    const names = [
      "always",
      "after 10",
      "after 20",
      "PAY",
      "any",
      "card done",
      "card failed",
      "bank done",
      "bank failed"
    ]
    expect(edges).toHaveLength(names.length * 2)
    expect(new Set(edges.map(({ guard, branch }) => `${guard}: ${branch}`))).toEqual(
      new Set(names.flatMap((name) => [`${name} 1: 1`, `${name} 2: 2`]))
    )
    const done = edges.filter(({ eventJson }) => eventJson === '{"type":"xstate.done.actor","actorId":"bank"}')
    expect(done.map(({ guard }) => guard)).toEqual(["bank done 1", "bank done 2"])
  })

  it("numbers choices of one actor completion even when they match different output", async () => {
    const definition = {
      id: "payment",
      initial: "cart",
      states: {
        cart: {
          invoke: {
            id: "auth",
            src: "authenticate",
            onDone: [
              { matches: { output: "card" }, target: "paid", guard: byCard },
              { matches: { output: "bank" }, target: "paid", guard: byBank }
            ]
          }
        },
        paid: {}
      }
    }
    const { edges } = await Effect.runPromise(drawDefinition(JSON.stringify(definition)))
    expect(edges.map(({ guard, branch }) => [guard, branch])).toEqual([
      [byCard.type, 1],
      [byBank.type, 2]
    ])
  })

  it("numbers guarded choices of one event that go to the same state", async () => {
    expect(
      await branchesOf([
        { target: "paid", guard: byCard },
        { target: "paid", guard: byBank }
      ])
    ).toEqual([
      ["paid", byCard.type, 1],
      ["paid", byBank.type, 2]
    ])
  })

  it("names completions of one actor invoked twice by id, and does not number them as choices of one event", async () => {
    const definition = {
      id: "payment",
      initial: "cart",
      states: {
        cart: {
          invoke: [
            { id: "card", src: "authenticate", onDone: { target: "paid", guard: byCard } },
            { id: "bank", src: "authenticate", onDone: { target: "paid", guard: byBank } }
          ]
        },
        paid: {}
      }
    }
    const { edges } = await Effect.runPromise(drawDefinition(JSON.stringify(definition)))
    expect(edges.map(({ label, actor, eventJson, branch }) => [label, actor, eventJson, branch])).toEqual([
      ["done: authenticate", { id: "card", twin: 1 }, '{"type":"xstate.done.actor","actorId":"card"}', undefined],
      ["done: authenticate", { id: "bank", twin: 2 }, '{"type":"xstate.done.actor","actorId":"bank"}', undefined]
    ])
  })

  it("gives a choice one number for every state it enters, and none to choices their targets tell apart", async () => {
    const regions = ["both.a.x", "both.b.y"]
    expect(
      await branchesOf([
        { target: regions, guard: byCard },
        { target: regions, guard: byBank }
      ])
    ).toEqual([
      ["both.a.x", byCard.type, 1],
      ["both.b.y", byCard.type, 1],
      ["both.a.x", byBank.type, 2],
      ["both.b.y", byBank.type, 2]
    ])
    expect(await branchesOf([{ target: "paid", guard: byCard }, { target: "both" }])).toEqual([
      ["paid", byCard.type, undefined],
      ["both", undefined, undefined]
    ])
  })

  it("numbers the fallback after them too", async () => {
    const PAY = [{ target: "paid", guard: byCard }, { target: "paid", guard: byBank }, { target: "both" }]
    expect((await branchesOf(PAY)).map(([, , branch]) => branch)).toEqual([1, 2, 3])
  })

  it("distinguishes a transition function's target from a guarded sibling going to the same state", async () => {
    const result = await Effect.runPromise(
      evaluate(`import { createMachine } from "xstate"
        export const payment = createMachine({
          id: "payment",
          initial: "cart",
          states: {
            cart: { on: { PAY: [
              ({ event }) => {
                if (event.customerHasCompletedAuthenticationByCard) return { target: "paid" }
              },
              ({ event }) => {
                if (event.customerHasCompletedAuthenticationByBank) return { target: "paid" }
                return { target: "review" }
              }
            ] } },
            paid: {},
            review: {}
          }
        })`)
    )
    const { edges } = toMachineGraph(result.machines[0]!.machine, undefined)
    expect(edges.map(({ target, guard, branch }) => [target, guard, branch])).toEqual([
      ["payment.paid", "event.customerHasCompletedAuthenticationByCard", 1],
      ["payment.paid", "event.customerHasCompletedAuthenticationByBank", 2],
      ["payment.review", "else", 3]
    ])
  })

  it("numbers the conditions one function goes to the same state under as one way, and gives them all", async () => {
    const result = await Effect.runPromise(
      evaluate(`import { createMachine } from "xstate"
        export const payment = createMachine({
          id: "payment",
          initial: "cart",
          states: {
            cart: { on: { PAY: [
              ({ event }) => {
                if (event.card) return { target: "paid" }
                if (event.bank) return { target: "paid" }
              },
              ({ event }) => {
                if (event.phone) return { target: "paid" }
              }
            ] } },
            paid: {}
          }
        })`)
    )
    const { edges } = toMachineGraph(result.machines[0]!.machine, undefined)
    expect(edges.map(({ guard, branch }) => [guard, branch])).toEqual([
      ["event.card, or event.bank", 1],
      ["event.phone", 2]
    ])
  })
})
