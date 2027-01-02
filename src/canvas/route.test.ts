import { describe, expect, it } from "vitest"
import { createActor, createMachine } from "xstate"

import { toMachineGraph } from "../machine/graph"

import { routeTo } from "./route"

const graph = toMachineGraph(
  createMachine({
    id: "order",
    initial: "cart",
    states: {
      cart: { on: { CHECKOUT: { target: "payment" }, HELP: { target: "help" } } },
      help: { on: { BACK: { target: "cart" } } },
      payment: {
        initial: "card",
        on: { CANCEL: { target: "cart" } },
        states: {
          card: { on: { PAY: { target: "processing" } } },
          processing: { on: { OK: { target: "#order.done" } } }
        }
      },
      done: { type: "final" },
      orphan: {}
    }
  }),
  undefined
)
const labels = (active: ReadonlyArray<string>, target: string) =>
  routeTo(graph, new Set(active), target)?.map((edge) => edge.label)

describe("routeTo", () => {
  it("finds the shortest run of events, entering a group at its initial state", () => {
    expect(labels(["order", "order.cart"], "order.done")).toEqual(["CHECKOUT", "PAY", "OK"])
    expect(labels(["order", "order.cart"], "order.payment.card")).toEqual(["CHECKOUT"])
    expect(labels(["order", "order.cart"], "order.payment")).toEqual(["CHECKOUT"])
  })

  it("takes a transition written on a group from a state inside it", () => {
    expect(labels(["order", "order.payment", "order.payment.processing"], "order.help")).toEqual(["CANCEL", "HELP"])
  })

  it("finds nothing for a state no transition enters, or from a final state", () => {
    expect(labels(["order", "order.cart"], "order.orphan")).toBeUndefined()
    expect(labels(["order", "order.done"], "order.cart")).toBeUndefined()
  })

  it("finds a path to the initial state of another region entered by the same event", () => {
    const machine = createMachine({
      id: "job",
      initial: "paused",
      states: {
        paused: { on: { RESUME: { target: "running.upload.resumed" } } },
        running: {
          type: "parallel",
          states: {
            upload: { initial: "fresh", states: { fresh: {}, resumed: {} } },
            audit: { initial: "waiting", states: { waiting: {} } }
          }
        }
      }
    })
    const actor = createActor(machine).start()
    actor.send({ type: "RESUME" })
    expect(actor.getSnapshot().value).toEqual({ running: { upload: "resumed", audit: "waiting" } })
    actor.stop()

    const route = routeTo(
      toMachineGraph(machine, undefined),
      new Set(["job", "job.paused"]),
      "job.running.audit.waiting"
    )
    expect(route?.map((edge) => edge.label)).toEqual(["RESUME"])
  })
})

it("prefers one sent event followed by automatic transitions to two sent events", () => {
  const graph = toMachineGraph(
    createMachine({
      id: "m",
      initial: "start",
      states: {
        start: { on: { MANUAL: { target: "confirm" }, AUTO: { target: "checking" } } },
        confirm: { on: { CONFIRM: { target: "done" } } },
        checking: { always: { target: "finishing" } },
        finishing: { always: { target: "done" } },
        done: { type: "final" }
      }
    }),
    undefined
  )
  const route = routeTo(graph, new Set(["m", "m.start"]), "m.done")
  expect(route?.filter((edge) => edge.eventJson !== undefined).map((edge) => edge.label)).toEqual(["AUTO"])
})

it("does not route back to a compound state's initial child through a targetless parent event", () => {
  const machine = createMachine({
    id: "checkout",
    initial: "payment",
    states: {
      payment: {
        initial: "details",
        on: { UPDATE_BILLING_ADDRESS: { context: { billingAddressUpdated: true } } },
        states: {
          details: { on: { CONTINUE: { target: "confirmation" } } },
          confirmation: {}
        }
      }
    },
    context: { billingAddressUpdated: false }
  })
  const actor = createActor(machine).start()
  actor.send({ type: "CONTINUE" })
  actor.send({ type: "UPDATE_BILLING_ADDRESS" })
  expect(actor.getSnapshot().value).toEqual({ payment: "confirmation" })
  actor.stop()

  const graph = toMachineGraph(machine, undefined)
  const active = new Set(["checkout", "checkout.payment", "checkout.payment.confirmation"])
  expect(routeTo(graph, active, "checkout.payment.details")).toBeUndefined()
})

it("routes around a parent event handled without leaving by the active child", () => {
  const machine = createMachine({
    id: "order",
    initial: "payment",
    states: {
      payment: {
        initial: "processing",
        on: { CANCEL: { target: "cart" } },
        states: {
          processing: {
            on: {
              CANCEL: { context: { cancellationRequested: true } },
              FAILED: { target: "retry" }
            }
          },
          retry: {}
        }
      },
      cart: {}
    },
    context: { cancellationRequested: false }
  })
  const actor = createActor(machine).start()
  actor.send({ type: "CANCEL" })
  expect(actor.getSnapshot().value).toEqual({ payment: "processing" })
  actor.send({ type: "FAILED" })
  actor.send({ type: "CANCEL" })
  expect(actor.getSnapshot().value).toBe("cart")
  actor.stop()

  const graph = toMachineGraph(machine, undefined)
  const active = new Set(["order", "order.payment", "order.payment.processing"])
  expect(routeTo(graph, active, "order.cart")?.map((edge) => edge.label)).toEqual(["FAILED", "CANCEL"])
})

it("knows which events a partial wildcard catches", () => {
  const graph = toMachineGraph(
    createMachine({
      id: "m",
      initial: "a",
      states: {
        a: {
          initial: "b",
          on: { "pay.now": { target: "paid" }, payout: { target: "out" } },
          states: { b: { on: { "pay.*": { context: {} } } } }
        },
        paid: {},
        out: {}
      }
    }),
    undefined
  )
  const active = new Set(["m", "m.a", "m.a.b"])
  expect(routeTo(graph, active, "m.paid")).toBeUndefined()
  expect(routeTo(graph, active, "m.out")).toHaveLength(1)
})

it("routes around a parent's event caught by a child's wildcard", () => {
  const machine = createMachine({
    id: "order",
    initial: "payment",
    states: {
      payment: {
        initial: "processing",
        on: { CANCEL: { target: "cart" } },
        states: {
          processing: {
            on: {
              FAILED: { target: "retry" },
              "*": { context: { unexpectedEvent: true } }
            }
          },
          retry: {}
        }
      },
      cart: {}
    },
    context: { unexpectedEvent: false }
  })
  const actor = createActor(machine).start()
  actor.send({ type: "CANCEL" })
  expect(actor.getSnapshot().value).toEqual({ payment: "processing" })
  actor.send({ type: "FAILED" })
  actor.send({ type: "CANCEL" })
  expect(actor.getSnapshot().value).toBe("cart")
  actor.stop()

  const graph = toMachineGraph(machine, undefined)
  const active = new Set(["order", "order.payment", "order.payment.processing"])
  expect(routeTo(graph, active, "order.cart")?.map((edge) => edge.label)).toEqual(["FAILED", "CANCEL"])
})

it("doesn't offer an outer event that another active region handles", () => {
  const graph = toMachineGraph(
    createMachine({
      id: "m",
      initial: "busy",
      states: {
        busy: {
          type: "parallel",
          on: { STOP: { target: "stopped" } },
          states: { upload: { on: { STOP: { context: {} } } }, audit: {} }
        },
        stopped: {}
      }
    }),
    undefined
  )
  expect(routeTo(graph, new Set(["m", "m.busy", "m.busy.upload", "m.busy.audit"]), "m.stopped")).toBeUndefined()
})

it("doesn't route through a parent event caught by a region entered along the way", () => {
  const graph = toMachineGraph(
    createMachine({
      id: "job",
      initial: "idle",
      states: {
        idle: { on: { START: { target: "running" } } },
        running: {
          type: "parallel",
          on: { CANCEL: { target: "cancelled" } },
          states: {
            upload: { on: { CANCEL: { context: {} } } },
            indexing: {}
          }
        },
        cancelled: {}
      }
    }),
    undefined
  )

  expect(routeTo(graph, new Set(["job", "job.idle"]), "job.cancelled")).toBeUndefined()
})

it("finds the way from wherever the machine really went, when another region kept an event it planned on", () => {
  const machine = createMachine({
    id: "job",
    context: {},
    initial: "running",
    states: {
      running: {
        type: "parallel",
        on: { CANCEL: { target: "cancelled" } },
        states: {
          indexing: {
            initial: "queued",
            states: { queued: { on: { INDEX: { target: "indexed" } } }, indexed: {} }
          },
          upload: {
            initial: "sending",
            states: {
              sending: { on: { CANCEL: { context: {} }, FLUSH: { target: "flushing" } } },
              flushing: { on: { CANCEL: { context: {} }, FINISH: { target: "ready" } } },
              ready: {}
            }
          }
        }
      },
      cancelled: {}
    }
  })
  const graph = toMachineGraph(machine, undefined)
  const actor = createActor(machine).start()
  const sent: Array<string> = []
  // As the chart walks: one event, then ask again.
  for (let walked = 0; walked < 6 && actor.getSnapshot().value !== "cancelled"; walked += 1) {
    const next = routeTo(graph, new Set(actor.getSnapshot().nodes.map((node) => node.id)), "job.cancelled")?.[0]
    if (next === undefined) break
    sent.push(next.label)
    actor.send({ type: next.label })
  }
  expect(actor.getSnapshot().value).toBe("cancelled")
  // `INDEX` isn't needed: the plan that began with it took the upload to be out of the way.
  expect(sent).toEqual(["INDEX", "FLUSH", "FINISH", "CANCEL"])
  actor.stop()
})
