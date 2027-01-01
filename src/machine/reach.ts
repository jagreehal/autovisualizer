/** Where the machine can go, read from its graph: which events get through, and which states nothing leads to. */
import { allStates, parentsOf } from "./graph"

import type { Branch, MachineGraph, StateGraphEdge, StateGraphNode } from "./graph"

/** Whether `edge` is a transition with no target: drawn as a loop, but it takes the machine nowhere. */
export function staysPut(graph: MachineGraph, edge: StateGraphEdge): boolean {
  const ways = graph.branches.filter(
    ({ source, target, label }) => source === edge.source && target === edge.target && label === edge.label
  )
  return ways.length > 0 && ways.every(({ way }) => way === undefined)
}

/**
 * How far an event gets. A state that always handles one, under no condition and not in code, which may turn it down,
 * keeps it from the states around it. `possible` says which states the machine can be in.
 */
export function eventsOf(graph: MachineGraph, possible: (state: string) => boolean = () => true) {
  const handled = new Map<string, Array<string>>()
  for (const { source, label, kind, guard, inferred, eventJson } of graph.edges)
    // A comparison draws removed transitions too: those have nothing to send.
    if (kind === "event" && eventJson !== undefined && guard === undefined && !inferred)
      handled.set(source, [...(handled.get(source) ?? []), label])
  const caught = (state: string, event: string) =>
    // `*` handles them all, and `pay.*` every one that starts that way.
    (handled.get(state) ?? []).some(
      (name) => name === event || (name.endsWith("*") && `${event}.`.startsWith(name.slice(0, -1)))
    )
  /** Whether the states inside `state` can let it through: every region has to, or one of the states it may be in. */
  const arrives = (state: StateGraphNode, event: string): boolean => {
    const inside = state.children.filter(({ kind }) => kind !== "history")
    const through = (child: StateGraphNode) => possible(child.id) && !caught(child.id, event) && arrives(child, event)
    if (state.kind === "parallel") return inside.every(through)
    return inside.length === 0 || state.initial === undefined || inside.some(through)
  }
  return { caught, arrives }
}

/**
 * States the machine can never be in, going by the chart: no run of transitions from where it starts leads there. Two
 * states that lead only to each other are unreachable, arrows and all.
 * Any states of two regions count as possible together, so each state listed is one the machine can never be in.
 */
export function unreachableStates(graph: MachineGraph): ReadonlySet<string> {
  const states = new Map(allStates(graph.root).map((state) => [state.id, state]))
  const parents = parentsOf(graph.root)

  const entered = new Set<string>()
  const opened = new Set<string>()
  /** `id` and everything it sits in. */
  const around = (id: string): ReadonlyArray<string> => {
    const parent = parents.get(id)
    return parent === undefined ? [id] : [id, ...around(parent)]
  }
  /** A state starts in its initial state, or in all its regions. */
  const open = (id: string) => {
    const state = states.get(id)
    if (state === undefined || opened.has(id)) return
    opened.add(id)
    entered.add(id)
    if (state.kind === "parallel") for (const region of state.children) open(region.id)
    if (state.initial !== undefined) open(state.initial)
    // Nothing is remembered the first time.
    go(id, state.fallback ?? [])
  }
  /** From `from` into `targets`, and whatever holds them and not `from`: regions there that none is in start as usual. */
  const go = (from: string, targets: ReadonlyArray<string>) => {
    const already = new Set(around(from))
    const entering = new Set(targets.flatMap(around))
    for (const target of targets) {
      open(target)
      for (const id of around(target)) {
        if (already.has(id)) break
        entered.add(id)
        const state = states.get(id)
        if (state?.kind === "parallel" && id !== target)
          for (const region of state.children) if (!entering.has(region.id)) open(region.id)
      }
    }
  }
  // Each way a transition can go, with every state it enters.
  const ways = new Map<string, Pick<typeof Branch.Type, "source" | "label" | "kind"> & { targets: Array<string> }>()
  for (const { way: key, source, label, kind, target } of graph.branches) {
    if (key === undefined) continue
    const way = ways.get(key) ?? { source, label, kind, targets: [] }
    way.targets.push(target)
    ways.set(key, way)
  }
  open(graph.root.id)
  const { arrives } = eventsOf(graph, (id) => entered.has(id))
  // Each way is taken once. One that can't be yet may be once more states have been entered.
  for (let before = 0; before !== entered.size;) {
    before = entered.size
    for (const [key, { source, label, kind, targets }] of ways) {
      const from = states.get(source)
      if (from === undefined || !entered.has(source) || (kind === "event" && !arrives(from, label))) continue
      ways.delete(key)
      go(source, targets)
    }
  }
  return new Set([...states.keys()].filter((id) => !entered.has(id)))
}
