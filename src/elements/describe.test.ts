import { describe, expect, it } from "vitest"
import { createActor, createMachine } from "xstate"

import { describeChart } from "./describe"

import { toMachineGraph } from "../machine/graph"

const machine = createMachine({
  id: "order",
  initial: "cart",
  states: {
    cart: { on: { CHECKOUT: { target: "payment", description: "Pay for it" } } },
    payment: {
      initial: "card",
      description: "Taking the money",
      states: { card: { on: { PAID: { target: "#order.done" } } } },
      on: { CANCEL: { target: "cart" } }
    },
    done: { type: "final" },
    orphan: {}
  }
})

describe("describeChart", () => {
  const graph = toMachineGraph(machine, undefined)

  it("summarises the machine, then says where each state's events lead", () => {
    expect(describeChart(graph).split("\n")).toEqual([
      "Statechart of order: 5 states and 3 transitions. It starts in cart. Nothing leads to orphan.",
      "cart: CHECKOUT (Pay for it) goes to payment.",
      "payment (a group): Taking the money; starts in payment.card; CANCEL goes to cart.",
      "payment.card: PAID goes to done.",
      "done (final): no events.",
      "orphan: no events."
    ])
  })

  it("does not describe a compound reset as staying in place", () => {
    const machine = createMachine({
      id: "checkout",
      initial: "payment",
      states: {
        payment: {
          initial: "details",
          states: {
            details: { on: { NEXT: { target: "confirm" } } },
            confirm: {}
          },
          on: { RESET: { target: "#checkout.payment", reenter: true } }
        }
      }
    })
    const actor = createActor(machine).start()
    actor.send({ type: "NEXT" })
    expect(actor.getSnapshot().value).toEqual({ payment: "confirm" })
    actor.send({ type: "RESET" })
    expect(actor.getSnapshot().value).toEqual({ payment: "details" })
    actor.stop()

    const description = describeChart(toMachineGraph(machine, undefined))
    expect(description).toContain("RESET starts it again")
  })

  it("reports only the active leaf when a parent and child have explicit ids", () => {
    const graph = toMachineGraph(
      createMachine({
        id: "order",
        initial: "payment",
        states: {
          payment: { id: "payment-group", initial: "card", states: { card: { id: "card-state" } } }
        }
      }),
      undefined
    )
    expect(describeChart(graph, ["order", "payment-group", "card-state"])).toContain("It is now in payment.card.")
  })

  it("says where the machine is, by its innermost states", () => {
    expect(describeChart(graph, ["order", "order.payment", "order.payment.card"])).toContain(
      "It is now in payment.card."
    )
  })
})
