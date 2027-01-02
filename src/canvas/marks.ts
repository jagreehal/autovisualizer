/** Which of the chart's marks a given chart draws, for its key. */
import { finalTone } from "./final-tone"
import { allStates } from "../machine/graph"

import type { Change } from "./diff"
import type { DetailValues } from "./Details"
import type { Laidout } from "./layout"
import type { MachineGraph } from "@/machine/graph"

export interface KeyProps {
  readonly graph: MachineGraph
  readonly laidout: Laidout
  /** A simulation is running: there is an active state, and events to send. */
  readonly simulating: boolean
  readonly counts: ReadonlyMap<string, number>
  readonly changes: ReadonlyMap<string, Change>
  readonly details: ReadonlyMap<string, DetailValues>
}

/** The marks this chart draws, in the order a reader meets them. */
export function marksOn({ graph, laidout, simulating, counts, changes, details }: KeyProps) {
  const states = allStates(graph.root)
  const finals = states.filter((state) => state.kind === "final").map((state) => finalTone(state.tags))
  const kinds = new Set(graph.edges.map((edge) => edge.kind))
  // A branch number takes the place of an icon.
  const icons = new Set(graph.edges.filter((edge) => edge.branch === undefined).map((edge) => edge.kind))
  const changed = new Set(changes.values())
  const marks = [
    ["active", simulating],
    ["sendable", simulating],
    ["initial", true],
    ["final", finals.includes("final")],
    ["errorFinal", finals.includes("errorFinal")],
    ["parallel", states.some((state) => state.kind === "parallel")],
    ["action", states.some((state) => state.entry !== undefined || state.exit !== undefined)],
    ["invoke", states.some((state) => state.invokes.length > 0)],
    ["guard", graph.edges.some((edge) => edge.guard !== undefined)],
    ["branch", graph.edges.some((edge) => edge.branch !== undefined)],
    ["inferred", graph.edges.some((edge) => edge.inferred)],
    ["always", kinds.has("always")],
    ["after", icons.has("after")],
    ["done", icons.has("done")],
    ["error", icons.has("error")],
    ["unreachable", laidout.nodes.some((node) => node.data.isUnreachable)],
    ["unused", [...counts.values()].includes(0)],
    ["details", details.size > 0],
    ["added", changed.has("added")],
    ["removed", changed.has("removed")]
  ] as const
  return marks.filter(([, drawn]) => drawn).map(([mark]) => mark)
}
export type Mark = ReturnType<typeof marksOn>[number]
