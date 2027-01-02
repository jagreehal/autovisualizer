/**
 * The run of transitions from where the machine is to a state that takes the fewest events: what "click a state to go
 * there" plays. Transitions the machine takes by itself (`always`) cost nothing.
 * It reads the drawn graph, so it can't know what a guard will decide; the simulation sends one event at a time and
 * asks again from wherever the machine really went.
 * Past the first event it follows one region at a time. The canvas plans again from wherever each event lands.
 * Search whole configurations if the plan itself has to be exact.
 */
import { allStates, parentsOf } from "../machine/graph"
import { eventsOf, staysPut } from "../machine/reach"

import { ancestry } from "./geometry"

import type { MachineGraph, StateGraphEdge } from "@/machine/graph"

/** The transitions to take, in order, or undefined when the graph shows no way from `active` to `target`. */
export function routeTo(
  graph: MachineGraph,
  active: ReadonlySet<string>,
  target: string
): ReadonlyArray<StateGraphEdge> | undefined {
  const states = new Map(allStates(graph.root).map((state) => [state.id, state]))
  const parents = parentsOf(graph.root)
  /** The atomic states entering `id` leaves the machine in: its initial state, or each region's. */
  const landings = (id: string): Array<string> => {
    const state = states.get(id)
    if (state === undefined) return [id]
    if (state.fallback !== undefined) return [id, ...state.fallback.flatMap(landings)]
    if (state.children.length === 0) return [id]
    if (state.kind === "parallel") return state.children.flatMap((child) => landings(child.id))
    return state.initial === undefined ? [id] : landings(state.initial)
  }
  const wayOf = (edge: StateGraphEdge) => `${edge.id.slice(0, edge.id.lastIndexOf(":"))} ${edge.branch}`
  /** Where taking `edge` from `from` leaves the machine: there, and at the start of any region entered along with it. */
  const entering = (from: string, edge: StateGraphEdge): Array<string> => {
    const already = new Set(ancestry(from, parents))
    const into = new Set(
      graph.edges.flatMap((other) => (wayOf(other) === wayOf(edge) ? ancestry(other.target, parents) : []))
    )
    const around = ancestry(edge.target, parents).slice(1)
    const beside = around
      .filter((id) => !already.has(id) && states.get(id)?.kind === "parallel")
      .flatMap((id) => states.get(id)?.children ?? [])
      .filter((region) => !into.has(region.id))
    return [edge.target, ...beside.map((region) => region.id)].flatMap(landings)
  }
  const written = new Map<string, Array<StateGraphEdge>>()
  const { caught, arrives } = eventsOf(graph)
  for (const edge of graph.edges) {
    const source = states.get(edge.source)
    if (source === undefined || staysPut(graph, edge) || (edge.kind === "event" && !arrives(source, edge.label)))
      continue
    written.set(edge.source, [...(written.get(edge.source) ?? []), edge])
  }
  const starts = [...active].filter((id) => states.get(id)?.children.length === 0)
  /** What can be taken from `at`: a transition leaves the state it is written on, or any state inside that one. */
  const leaving = (at: string) => {
    // A region that handles an event keeps it from the states around them all. Which others are active is only known
    // for where the machine is now.
    const together = (starts.includes(at) ? starts : [at]).map((id) => ancestry(id, parents))
    return ancestry(at, parents).flatMap((id) => {
      const inner = together.flatMap((path) => path.slice(0, Math.max(0, path.indexOf(id))))
      return (written.get(id) ?? []).filter(
        (edge) => !(edge.kind === "event" && inner.some((state) => caught(state, edge.label)))
      )
    })
  }

  const cameBy = new Map<string, { readonly edge: StateGraphEdge; readonly from: string }>()
  const events = new Map(starts.map((id) => [id, 0]))
  const routeVia = (from: string, last: StateGraphEdge) => {
    const route = [last]
    for (let step = cameBy.get(from); step !== undefined; step = cameBy.get(step.from)) route.unshift(step.edge)
    return route
  }
  // States an event further away wait for the next round; those reached for free join this one.
  let round = starts
  for (let sent = 0; round.length > 0; sent += 1) {
    const next: Array<string> = []
    let found: ReadonlyArray<StateGraphEdge> | undefined
    for (const at of round) {
      // Reached more cheaply since it was put here.
      if ((events.get(at) ?? sent) < sent) continue
      for (const edge of leaving(at)) {
        const free = edge.kind === "always"
        const entered = entering(at, edge)
        if (entered.some((id) => ancestry(id, parents).includes(target))) {
          if (free) return routeVia(at, edge)
          found ??= routeVia(at, edge)
        }
        const cost = free ? sent : sent + 1
        for (const id of entered) {
          if ((events.get(id) ?? Infinity) <= cost) continue
          events.set(id, cost)
          cameBy.set(id, { edge, from: at })
          if (free) round.push(id)
          else next.push(id)
        }
      }
    }
    // Not before the whole round: a free transition later in it would have been one event fewer.
    if (found !== undefined) return found
    round = next
  }
  return undefined
}
