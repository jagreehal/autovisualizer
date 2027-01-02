/**
 * Two versions of a machine as one chart: the later version, with the states and transitions the earlier one had
 * and it lost put back, so a reader sees what was added, what was removed and what can no longer be reached.
 */
import { allStates, parentsOf } from "../machine/graph"

import type { MachineGraph, StateGraphEdge, StateGraphNode } from "@/machine/graph"

export type Change = "added" | "removed"

export interface Diffed {
  readonly graph: MachineGraph
  /** What changed, by state id and by edge id. Unchanged states and edges are left out. */
  readonly changes: ReadonlyMap<string, Change>
}

// With its condition: a transition now taken under another one is drawn as it was and as it is.
const edgeKey = (edge: StateGraphEdge) => [edge.source, edge.kind, edge.label, edge.target, edge.guard].join("\u0000")

/** `after`, with what `before` had and `after` dropped put back, and every difference marked. */
export function diffGraphs(before: MachineGraph, after: MachineGraph): Diffed {
  // The machine may have been renamed: read `before`'s ids as `after`'s.
  const from = before.root.id
  const to = after.root.id
  const rename = (id: string) => (id === from || id.startsWith(`${from}.`) ? to + id.slice(from.length) : id)
  const renamed = (state: StateGraphNode): StateGraphNode => ({
    ...state,
    id: rename(state.id),
    initial: state.initial === undefined ? undefined : rename(state.initial),
    children: state.children.map(renamed)
  })
  const old = renamed(before.root)

  const changes = new Map<string, Change>()
  const afterIds = new Set(allStates(after.root).map((state) => state.id))
  const oldIds = new Set(allStates(old).map((state) => state.id))
  for (const id of afterIds) if (!oldIds.has(id)) changes.set(id, "added")

  const parents = parentsOf(old)
  const now = parentsOf(after.root)
  const keys = new Map(allStates(old).map((state) => [state.id, state.key]))
  // A state with its own id keeps it under another parent or name: added as it is now, and removed as it was, each
  // with everything inside it. Parents come before their children here.
  const moved = new Set<string>()
  for (const { id, key } of allStates(after.root)) {
    if (id === to || !oldIds.has(id)) continue
    const parent = now.get(id)
    if (parents.get(id) !== parent || keys.get(id) !== key || (parent !== undefined && moved.has(parent))) moved.add(id)
  }
  for (const id of moved) changes.set(id, "added")

  /** The id, in the chart of both, of a state that is in `old`. */
  const was = (id: string) => (moved.has(id) ? `removed:${id}` : id)

  // What left goes back where it was, under its old parent, with everything that was in it.
  const left = (state: StateGraphNode) => !afterIds.has(state.id) || moved.has(state.id)
  const gone = (state: StateGraphNode): StateGraphNode => ({
    ...state,
    id: was(state.id),
    initial: state.initial === undefined ? undefined : was(state.initial),
    children: state.children.map(gone)
  })
  const removed = allStates(old).filter(left)
  for (const state of removed) changes.set(was(state.id), "removed")
  const restore = (state: StateGraphNode): StateGraphNode => ({
    ...state,
    children: [
      ...state.children.map(restore),
      ...(moved.has(state.id) ? [] : removed.filter(({ id }) => parents.get(id) === state.id).map(gone))
    ]
  })

  // To and from a state that moved, a transition is drawn at both places too.
  const oldEdges = before.edges.map((edge) => ({
    ...edge,
    source: was(rename(edge.source)),
    target: was(rename(edge.target))
  }))
  const oldKeys = new Set(oldEdges.map(edgeKey))
  const afterKeys = new Set(after.edges.map(edgeKey))
  for (const edge of after.edges) if (!oldKeys.has(edgeKey(edge))) changes.set(edge.id, "added")
  const lost = oldEdges
    .filter((edge) => !afterKeys.has(edgeKey(edge)))
    // Nothing to send: the machine on the page doesn't have it any more.
    .map((edge) => ({ ...edge, id: `removed:${edge.id}`, eventJson: undefined }))
  for (const edge of lost) changes.set(edge.id, "removed")

  return { graph: { ...after, root: restore(after.root), edges: [...after.edges, ...lost] }, changes }
}
