/** How a review names states and transitions. */
import type { MachineGraph, StateGraphEdge } from "../machine/graph"

/** `checkout.cart` → `cart`: the machine is already named on every line. */
export const short = (graph: MachineGraph, stateId: string) =>
  stateId.startsWith(`${graph.id}.`) ? stateId.slice(graph.id.length + 1) : stateId

export const transitionText = (graph: MachineGraph, edge: StateGraphEdge, label = edge.label) =>
  `${short(graph, edge.source)} --${label}--> ${short(graph, edge.target)}`

/** A transition without its delay: a longer wait is the same timer, changed. */
export const placeOf = (graph: MachineGraph, edge: StateGraphEdge) =>
  transitionText(graph, edge, edge.kind === "after" ? "after" : edge.label)
