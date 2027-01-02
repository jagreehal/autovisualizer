import { Effect } from "effect"
import { describe, expect, it } from "vitest"
import { createMachine } from "xstate"

import { toMachineGraph } from "../machine/graph"
import { drawDefinition } from "../machine/in-page"

import { diffGraphs } from "./diff"
import { eventName } from "./geometry"

import type { MachineGraph, StateGraphEdge, StateGraphNode } from "@/machine/graph"

const state = (id: string, children: ReadonlyArray<StateGraphNode> = []): StateGraphNode => ({
  id,
  key: id.split(".").pop() ?? id,
  kind: children.length > 0 ? "compound" : "atomic",
  initial: children[0]?.id,
  invokes: [],
  entry: undefined,
  exit: undefined,
  tags: [],
  description: undefined,
  children
})

const edge = (source: string, type: string, target: string): StateGraphEdge => ({
  id: `${source}:${type}`,
  source,
  target,
  eventJson: JSON.stringify({ type }),
  label: type,
  kind: "event",
  inferred: false,
  branch: undefined,
  guard: undefined
})

const machine = (id: string, states: ReadonlyArray<string>, edges: ReadonlyArray<StateGraphEdge>): MachineGraph => ({
  id,
  root: state(
    id,
    states.map((key) => state(`${id}.${key}`))
  ),
  edges,
  unresolved: [],
  branches: [],
  definitionJson: "{}"
})

// The checkout PR: RETRY now loops back into payment, and REFUND is gone.
const before = machine(
  "checkout",
  ["payment", "declined", "refund"],
  [edge("checkout.payment", "FAIL", "checkout.declined"), edge("checkout.declined", "REFUND", "checkout.refund")]
)
const after = machine(
  "checkout",
  ["payment", "declined", "refund"],
  [edge("checkout.payment", "FAIL", "checkout.declined"), edge("checkout.declined", "RETRY", "checkout.payment")]
)

describe("diffGraphs", () => {
  it("keeps an existing payload choice when its match fields are reordered", async () => {
    const graphWith = (matches: ReadonlyArray<Readonly<Record<string, string>>>) =>
      Effect.runPromise(
        drawDefinition(
          JSON.stringify({
            id: "checkout",
            initial: "cart",
            states: {
              cart: { on: { PAY: matches.map((match) => ({ matches: match, target: "paid" })) } },
              paid: {}
            }
          })
        )
      )
    const { graph, changes } = diffGraphs(
      await graphWith([{ method: "card", currency: "GBP" }]),
      await graphWith([
        { currency: "GBP", method: "bank" },
        { currency: "GBP", method: "card" }
      ])
    )
    expect(graph.edges.filter((edge) => changes.get(edge.id) === "added").map((edge) => edge.eventJson)).toEqual([
      '{"type":"PAY","currency":"GBP","method":"bank"}'
    ])
  })

  it("marks the new payload choice, even when it is inserted before an existing choice", async () => {
    const graphWith = (methods: ReadonlyArray<string>) =>
      Effect.runPromise(
        drawDefinition(
          JSON.stringify({
            id: "checkout",
            initial: "cart",
            states: {
              cart: { on: { PAY: methods.map((method) => ({ matches: { method }, target: "paid" })) } },
              paid: {}
            }
          })
        )
      )
    const { graph, changes } = diffGraphs(await graphWith(["card"]), await graphWith(["bank", "card"]))
    expect(graph.edges.filter((edge) => changes.get(edge.id) === "added").map((edge) => edge.eventJson)).toEqual([
      '{"type":"PAY","method":"bank"}'
    ])
  })

  describe("of a state that invokes one actor twice", () => {
    const graphWith = (invoke: ReadonlyArray<object>, id = "checkout") =>
      Effect.runPromise(drawDefinition(JSON.stringify({ id, initial: "cart", states: { cart: { invoke }, paid: {} } })))
    const actor = (id?: string, guard?: string) => ({
      id,
      src: "authenticate",
      onDone: { target: "paid", ...(guard && { guard: { type: guard } }) }
    })
    const changed = async (before: Promise<MachineGraph>, after: Promise<MachineGraph>) => {
      const { graph, changes } = diffGraphs(await before, await after)
      return graph.edges.flatMap((edge) => (changes.has(edge.id) ? [[eventName(edge), changes.get(edge.id)]] : []))
    }

    it.each([
      ["ids", [actor("card")], [actor("card"), actor("bank")], "bank"],
      ["ids, the new one first", [actor("card")], [actor("bank"), actor("card")], "bank"],
      ["ids given as the second is added", [actor()], [actor("card"), actor("bank")], "bank"],
      ["no ids", [actor()], [actor(), actor()], "#2"],
      ["no ids, the new one first and told apart by its guard", [actor()], [actor(undefined, "new"), actor()], "#1"]
    ])("marks only the one added: %s", async (_, before, after, added) => {
      expect(await changed(graphWith(before), graphWith(after))).toEqual([[`done: authenticate (${added})`, "added"]])
    })

    it("shows when a different named actor takes over a completion transition", async () => {
      expect(
        await changed(graphWith([actor("card"), actor("bank")]), graphWith([actor("card"), actor("wallet")]))
      ).toEqual([
        ["done: authenticate (wallet)", "added"],
        ["done: authenticate (bank)", "removed"]
      ])
    })

    it("marks nothing when the only actor of its name is given another id", async () => {
      expect(await changed(graphWith([actor("card")]), graphWith([actor("wallet")]))).toEqual([])
    })

    it("keeps matching a named actor when its output match changes and another actor is added first", async () => {
      const completing = (id: string, output: string) => ({
        ...actor(id),
        onDone: { target: "paid", matches: { output } }
      })
      expect(
        await changed(
          graphWith([completing("card", "approved")]),
          graphWith([completing("bank", "approved"), completing("card", "verified")])
        )
      ).toEqual([["done: authenticate (bank)", "added"]])
    })

    it.each([
      ["no ids of their own", "checkout", [actor(), actor()]],
      ["no ids of their own, in a machine with a quote in its name", 'check"out', [actor(), actor()]],
      ["ids that start with their state's", "checkout", [actor("checkout.cart:card"), actor("checkout.cart:bank")]]
    ])("marks nothing when the machine is renamed: %s", async (_, was, invoke) => {
      expect(await changed(graphWith(invoke, was), graphWith(invoke, "payment"))).toEqual([])
    })

    it("pairs choices of the same actor completion by their output before marking additions", async () => {
      const completing = (...outputs: ReadonlyArray<string>) => [
        {
          id: "auth",
          src: "authenticate",
          onDone: outputs.map((output) => ({
            matches: { output },
            guard: { type: "customerHasCompletedAuthenticationInTime" },
            target: "paid"
          }))
        }
      ]
      const { graph, changes } = diffGraphs(
        await graphWith(completing("card")),
        await graphWith(completing("bank", "card"))
      )
      expect(graph.edges.filter((edge) => changes.get(edge.id) === "added").map((edge) => edge.eventJson)).toEqual([
        '{"type":"xstate.done.actor","output":"bank","actorId":"auth"}'
      ])
    })

    it("does not suffix an ordinary event just because its payload matches an actor ID", async () => {
      const graph = await Effect.runPromise(
        drawDefinition(
          JSON.stringify({
            initial: "cart",
            states: {
              cart: {
                invoke: [actor("card"), actor("bank")],
                on: { PAY: { matches: { actorId: "card" }, target: "paid" } }
              },
              paid: {}
            }
          })
        )
      )
      const pay = graph.edges.find((edge) => edge.label === "PAY")!
      expect(eventName(pay)).toBe("PAY")
    })

    it("keeps actorId fields nested in an actor completion's output when matching choices", async () => {
      const completing = (...ids: ReadonlyArray<string>) => [
        {
          id: "auth",
          src: "authenticate",
          onDone: ids.map((actorId) => ({ matches: { output: { actorId } }, target: "paid" }))
        }
      ]
      const { graph, changes } = diffGraphs(
        await graphWith(completing("card")),
        await graphWith(completing("bank", "card"))
      )
      expect(graph.edges.filter((edge) => changes.get(edge.id) === "added").map((edge) => edge.eventJson)).toEqual([
        '{"type":"xstate.done.actor","output":{"actorId":"bank"},"actorId":"auth"}'
      ])
    })

    it("marks nothing when another actor is invoked before them", async () => {
      const both = [actor(), actor()]
      expect(await changed(graphWith(both), graphWith([{ src: "audit" }, ...both]))).toEqual([])
    })

    it("gives distinct labels to an authored numeric id and an unnamed twin", async () => {
      const graph = await graphWith([actor("2"), actor()])
      expect(new Set(graph.edges.map(eventName)).size).toBe(2)
    })
  })

  it("marks a user event replacing an automatic transition with the same label", () => {
    const event = edge("m.closed", "always", "m.open")
    const automatic: StateGraphEdge = { ...event, kind: "always", eventJson: undefined }
    const before = machine("m", ["closed", "open"], [automatic])
    const after = machine("m", ["closed", "open"], [event])
    const diff = diffGraphs(before, after)
    expect([...diff.changes]).toEqual([
      [event.id, "added"],
      [`removed:${automatic.id}`, "removed"]
    ])
  })

  it("marks an added transition and keeps a removed one, with nothing to send", () => {
    const { graph, changes } = diffGraphs(before, after)
    expect(changes.get("checkout.declined:RETRY")).toBe("added")
    expect(changes.get("checkout.payment:FAIL")).toBeUndefined()
    const lost = graph.edges.find((e) => e.label === "REFUND")
    expect(lost?.id).toBe("removed:checkout.declined:REFUND")
    expect(changes.get(lost?.id ?? "")).toBe("removed")
    expect(lost?.eventJson).toBeUndefined()
  })

  it("puts a removed state back under its old parent, and marks a new one", () => {
    const later = machine("checkout", ["payment", "declined", "confirmed"], after.edges)
    const { graph, changes } = diffGraphs(before, later)
    expect(graph.root.children.map((s) => s.key)).toEqual(["payment", "declined", "confirmed", "refund"])
    expect(changes.get("checkout.refund")).toBe("removed")
    expect(changes.get("checkout.confirmed")).toBe("added")
  })

  it("reads a renamed machine's states as the same states", () => {
    const renamed = machine(
      "shop",
      ["payment", "declined", "refund"],
      [edge("shop.payment", "FAIL", "shop.declined"), edge("shop.declined", "REFUND", "shop.refund")]
    )
    expect(diffGraphs(before, renamed).changes.size).toBe(0)
  })

  it("draws a state that moved to another parent where it is, and as removed from where it was", () => {
    const parent = (id: string, children: ReadonlyArray<StateGraphNode>) => state(id, children)
    // `#pay` sat inside `old`; the change deletes `old` and moves `#pay` up beside `idle`.
    const was: MachineGraph = {
      ...machine("m", ["idle"], []),
      root: state("m", [state("m.idle"), parent("m.old", [state("pay"), state("m.old.gone")])])
    }
    const now: MachineGraph = { ...machine("m", ["idle"], []), root: state("m", [state("m.idle"), state("pay")]) }
    const { graph, changes } = diffGraphs(was, now)
    const ids = (node: StateGraphNode): Array<string> => [node.id, ...node.children.flatMap(ids)]
    expect(ids(graph.root).filter((id) => id === "pay")).toHaveLength(1)
    expect(changes.get("pay")).toBe("added")
    expect(changes.get("removed:pay")).toBe("removed")
    expect(changes.get("m.old")).toBe("removed")
    expect(changes.get("m.old.gone")).toBe("removed")
    expect(graph.root.children.find((s) => s.id === "m.old")?.children.map((s) => s.id)).toEqual([
      "removed:pay",
      "m.old.gone"
    ])
  })

  it("draws the child transitions in both copies of a moved compound state", () => {
    const payment = {
      id: "payment",
      initial: "details",
      states: {
        details: { id: "billingDetails", on: { CONTINUE: { target: "confirm" } } },
        confirm: { id: "confirmPayment" }
      }
    }
    const before = toMachineGraph(
      createMachine({
        id: "order",
        initial: "checkout",
        states: { checkout: { initial: "payment", states: { payment } } }
      }),
      undefined
    )
    const after = toMachineGraph(createMachine({ id: "order", initial: "payment", states: { payment } }), undefined)
    const { graph, changes } = diffGraphs(before, after)
    const oldPayment = graph.root.children.find((node) => node.key === "checkout")?.children[0]
    const oldChildren = oldPayment?.children.map((node) => node.id) ?? []
    const removed = graph.edges.find((edge) => edge.label === "CONTINUE" && changes.get(edge.id) === "removed")
    expect(removed).toBeDefined()
    expect(oldChildren).toEqual(expect.arrayContaining([removed?.source, removed?.target]))
    const added = graph.edges.find((edge) => edge.label === "CONTINUE" && changes.get(edge.id) === "added")
    expect(added).toBeDefined()
  })
})
