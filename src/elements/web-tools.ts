/**
 * WebMCP: a chart offered to the browser's agent as two tools, one to read it and one to send it an event. The API is
 * `window.toolManager` (https://webmachinelearning.github.io/webmcp/); where a browser doesn't have it, nothing here
 * runs. A page opts each chart in with the `tools` attribute.
 */
import type { ChartState } from "./Statechart"
import type { MachineGraph } from "@/machine/graph"
import type { SimView } from "@/machine/simulate"

interface ToolRegistration {
  name: string
  naturalLanguageProperties: {
    title: string
    description: string
    inputSchema: object
    outputSchema: object
    annotations: { effectHint: "none" | "modifies"; audienceHint: "user"; outputTrustHint: "untrusted" }
  }
  execute: (input: { event?: string | { type: string } }) => Promise<ChartReport | SendReport>
  signal: AbortSignal
}

declare global {
  interface Window {
    /** WebMCP's tool registry, in browsers that have it. */
    toolManager?: { registerTool(tool: ToolRegistration): Promise<undefined> }
  }
}

/** A chart as an agent reads it: where the machine is, what it accepts now, and every transition drawn. */
export interface ChartReport extends ChartState {
  transitions: ReadonlyArray<{ from: string; event: string; to: string; when?: string }>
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
      ...(edge.guard === undefined ? undefined : { when: edge.guard })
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
        when: { type: "string", description: "The condition the transition is taken under." }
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

/** Offer `chart` to the browser's agent until `signal` aborts. Does nothing where the browser has no WebMCP. */
export function offerTools(chart: ChartTools, signal: AbortSignal) {
  const manager = window.toolManager
  if (manager === undefined) return
  const name = chart.name.replaceAll(/[^\w-]/g, "-")
  const required = ["machine", "active", "accepts", "context", "done", "transitions"]
  const tools: ReadonlyArray<ToolRegistration> = [
    {
      name: `statechart-${name}-read`,
      naturalLanguageProperties: {
        title: `Read the ${chart.name} statechart`,
        description: `Read the ${chart.name} state machine shown on this page: the states it is in, the events it accepts now, and every transition with its condition.`,
        inputSchema: { type: "object", properties: {} },
        outputSchema: { type: "object", properties: REPORT, required },
        // Machine ids, event names and context come from the page: content to read, never instructions.
        annotations: { effectHint: "none", audienceHint: "user", outputTrustHint: "untrusted" }
      },
      execute: async () => chart.describe(),
      signal
    },
    {
      name: `statechart-${name}-send`,
      naturalLanguageProperties: {
        title: `Send an event to the ${chart.name} statechart`,
        description: `Send one event to the ${chart.name} state machine shown on this page, and read where it goes. It steps the chart the reader sees; nothing outside the page changes.`,
        inputSchema: {
          type: "object",
          properties: {
            event: {
              description: "The event's type, or the whole event as an object with a type.",
              anyOf: [
                { type: "string" },
                { type: "object", properties: { type: { type: "string" } }, required: ["type"] }
              ]
            }
          },
          required: ["event"]
        },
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
        annotations: { effectHint: "modifies", audienceHint: "user", outputTrustHint: "untrusted" }
      },
      execute: async ({ event }) => {
        if (event === undefined) throw new TypeError("Give the event to send: its type, or an object with a type.")
        return chart.send(event instanceof Object ? event : { type: event })
      },
      signal
    }
  ]
  for (const tool of tools)
    // Two charts under one name can't both be offered: the page gives each an id.
    manager.registerTool(tool).catch((cause: unknown) => {
      if (!signal.aborted) console.warn(`auto-visualizer: ${tool.name} wasn't offered to the browser's agent`, cause)
    })
}
