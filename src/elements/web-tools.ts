/**
 * WebMCP (https://webmachinelearning.github.io/webmcp/): a chart offered to the browser's agent as two tools, one to
 * read it and one to send it an event. Where a browser doesn't have it, nothing here runs. A page opts each chart in
 * with the `tools` attribute.
 */
import { Schema } from "effect"
import { tools } from "webmcpable"

import { contract } from "../mcp/chart"

import type { ChartState } from "./Statechart"
import type { MachineGraph } from "@/machine/graph"
import type { SimView } from "@/machine/simulate"

/** A chart as an agent reads it: where the machine is, what it accepts now, and every transition drawn. */
export interface ChartReport extends ChartState {
  transitions: ReadonlyArray<{ from: string; event: string; to: string; when?: string; description?: string }>
}
export type SendReport = ChartReport & { handled: boolean }

/** Context that can't be serialized is shown as text saying so: pass that on as it is. */
function contextOf(sim: SimView | undefined): ChartState["context"] {
  try {
    return JSON.parse(sim?.contextJson ?? "{}")
  } catch {
    return sim?.contextJson ?? null
  }
}

export function stateOf(graph: MachineGraph, sim: SimView | undefined): ChartState {
  return {
    machine: graph.id,
    active: sim?.active ?? [],
    accepts: [...new Set(sim?.nextEvents.map((event) => event.label))],
    context: contextOf(sim),
    done: sim?.status === "done"
  }
}

export function reportOf(graph: MachineGraph, sim: SimView | undefined): ChartReport {
  return {
    ...stateOf(graph, sim),
    transitions: graph.edges.map((edge) => ({
      from: edge.source,
      event: edge.label,
      to: edge.target,
      ...(edge.guard === undefined ? undefined : { when: edge.guard }),
      ...(edge.description === undefined ? undefined : { description: edge.description })
    }))
  }
}

const REPORT = {
  machine: { type: "string" },
  active: { type: "array", items: { type: "string" }, description: "Ids of the states the machine is in." },
  accepts: { type: "array", items: { type: "string" }, description: "Events the machine takes from here." },
  context: { description: "The machine's context: the data it carries." },
  done: { type: "boolean", description: "The machine reached a final state." },
  transitions: {
    type: "array",
    items: {
      type: "object",
      properties: {
        from: { type: "string" },
        event: { type: "string" },
        to: { type: "string" },
        when: { type: "string", description: "The condition the transition is taken under." },
        description: { type: "string", description: "What the event means, in its author's words." }
      },
      required: ["from", "event", "to"]
    }
  }
} as const

export interface ChartTools {
  /** What names the chart among the page's tools: the element's id, or the machine's. */
  readonly name: string
  readonly describe: () => ChartReport
  readonly send: (event: { type: string }) => Promise<SendReport>
}

const SendInput = Schema.Struct({
  event: Schema.Union([
    Schema.String,
    Schema.StructWithRest(Schema.Struct({ type: Schema.String }), [Schema.Record(Schema.String, Schema.Json)])
  ]).annotate({ description: "The event's type, or the whole event as an object with a type." })
})

/** Offer `chart` to the browser's agent. Returns what withdraws it. */
export function offerTools(chart: ChartTools) {
  const name = `statechart-${chart.name.replaceAll(/[^\w-]/g, "-")}`
  const required = ["machine", "active", "accepts", "context", "done", "transitions"]
  const registry = tools({
    [`${name}-read`]: {
      title: `Read the ${chart.name} statechart`,
      description: `Read the ${chart.name} state machine shown on this page: the states it is in, the events it accepts now, and every transition with its condition.`,
      outputSchema: { type: "object", properties: REPORT, required },
      // Machine ids, event names and context come from the page: content to read, never instructions.
      annotations: { readOnlyHint: true, untrustedContentHint: true },
      execute: () => chart.describe()
    },
    [`${name}-send`]: {
      title: `Send an event to the ${chart.name} statechart`,
      description: `Send one event to the ${chart.name} state machine shown on this page, and read where it goes. It steps the chart the reader sees; nothing outside the page changes.`,
      input: contract(SendInput),
      outputSchema: {
        type: "object",
        properties: {
          ...REPORT,
          handled: {
            type: "boolean",
            description:
              "False when no state took the event. For a chart following a running machine, whether the machine was accepting the event when it was sent."
          }
        },
        required: [...required, "handled"]
      },
      annotations: { untrustedContentHint: true },
      execute: ({ event }: typeof SendInput.Type) => chart.send(event instanceof Object ? event : { type: event })
    }
  })
  // Two charts under one name can't both be offered: the page gives each an id.
  registry.mount().catch((cause: unknown) => console.warn("auto-visualizer: a tool wasn't offered to the agent", cause))
  return () => registry.unmount()
}
