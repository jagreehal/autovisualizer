/**
 * A statechart in words: what a reader who can't see the drawing, a search engine or a model gets in its place. One
 * sentence of summary, then a line per state with where each of its events leads.
 */
import { staysPut, unreachableStates } from "../machine/reach"
import { plural } from "../lib/text"

import type { MachineGraph, StateGraphEdge, StateGraphNode } from "../machine/graph"

/** Every state under `root`, with its path of keys from the machine: `payment.processing`. */
export function pathsOf(root: StateGraphNode) {
  const paths = new Map<string, string>()
  const states: Array<StateGraphNode> = []
  const visit = (state: StateGraphNode, path: string) => {
    for (const child of state.children) {
      const childPath = path === "" ? child.key : `${path}.${child.key}`
      paths.set(child.id, childPath)
      states.push(child)
      visit(child, childPath)
    }
  }
  visit(root, "")
  return { paths, states }
}

const KIND = {
  atomic: "",
  compound: " (a group)",
  parallel: " (its regions run together)",
  final: " (final)",
  history: " (history)",
  choice: " (a choice)"
} as const

function transition(edge: StateGraphEdge, name: (id: string) => string, restarts: boolean) {
  const when = edge.guard === undefined ? "" : ` when ${edge.guard}`
  const to = restarts ? "starts it again" : edge.source === edge.target ? "stays here" : `goes to ${name(edge.target)}`
  return `${edge.label}${when} ${to}`
}

/** The innermost of the `active` states, read from the machine: a state's id needn't start with its parent's. */
export function activeLeaves(root: StateGraphNode, active: ReadonlyArray<string>): Array<StateGraphNode> {
  const inside = root.children.flatMap((child) => activeLeaves(child, active))
  return inside.length === 0 && active.includes(root.id) ? [root] : inside
}

/** `active` are the ids of the states the machine is in, when the chart is showing one. */
export function describeChart(graph: MachineGraph, active: ReadonlyArray<string> = []): string {
  const { paths, states } = pathsOf(graph.root)
  const name = (id: string) => paths.get(id) ?? (id === graph.root.id ? graph.id : id)
  const initial = graph.root.initial === undefined ? undefined : name(graph.root.initial)
  const unreachable = [...unreachableStates(graph)].map(name)
  const leaves = activeLeaves(graph.root, active)
  const lines = [
    [
      `Statechart of ${graph.id}: ${plural(states.length, "state")} and ${plural(graph.edges.length, "transition")}.`,
      initial === undefined ? undefined : `It starts in ${initial}.`,
      leaves.length === 0 ? undefined : `It is now in ${leaves.map((state) => name(state.id)).join(" and ")}.`,
      unreachable.length === 0 ? undefined : `Nothing leads to ${unreachable.join(", ")}.`
    ]
      .filter((part) => part !== undefined)
      .join(" ")
  ]
  for (const state of [graph.root, ...states]) {
    const out = graph.edges.filter((edge) => edge.source === state.id)
    const about = [
      state.description,
      state.initial === undefined || state === graph.root ? undefined : `starts in ${name(state.initial)}`,
      state.invokes.length === 0 ? undefined : `runs ${state.invokes.join(", ")}`,
      // A group sent to itself goes back to where it starts.
      ...out.map((edge) =>
        transition(edge, name, edge.target === state.id && state.children.length > 0 && !staysPut(graph, edge))
      )
    ].filter((part) => part !== undefined && part !== "")
    if (state === graph.root && about.length === 0) continue
    const label = state === graph.root ? `Anywhere in ${graph.id}` : `${name(state.id)}${KIND[state.kind]}`
    lines.push(about.length === 0 ? `${label}: no events.` : `${label}: ${about.join("; ")}.`)
  }
  return lines.join("\n")
}
