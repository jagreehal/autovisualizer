/** What changed between two versions of a machine. */
import { diffGraphs } from "../canvas/diff"
import { unreachableStates } from "../machine/reach"
import { placeOf, short, transitionText } from "./names"
import { behaviorOf, reordered, unexplained } from "./behavior"
import { allStates, parentsOf } from "../machine/graph"
import { toMermaid } from "./mermaid"

import type { MachineGraph, StateGraphEdge } from "../machine/graph"
import type { MachineSize, ReviewMachine } from "./report"

/** What makes a transition the same one in both versions. Not a timer's delay: a longer wait is that timer, changed. */
const transitionKey = (graph: MachineGraph, edge: StateGraphEdge) =>
  // Nor by its name alone: an event can be called `always`.
  `${edge.kind} ${placeOf(graph, edge)}`

const transitionsOf = (graph: MachineGraph) =>
  graph.edges.map((edge) => ({ key: transitionKey(graph, edge), text: transitionText(graph, edge) }))

const sizeOf = (graph: MachineGraph): MachineSize => ({
  states: allStates(graph.root).length - 1,
  transitions: graph.edges.length
})

/** `after` without the items in `before`, keeping duplicates that `before` had fewer of. */
function minus(after: ReadonlyArray<string>, before: ReadonlyArray<string>): ReadonlyArray<string> {
  const asIs = (items: ReadonlyArray<string>) => items.map((text) => ({ key: text, text }))
  return minusByKey(asIs(after), asIs(before))
}

interface Keyed {
  readonly key: string
  readonly text: string
}
function minusByKey(after: ReadonlyArray<Keyed>, before: ReadonlyArray<Keyed>) {
  const left = new Map<string, number>()
  for (const { key } of before) left.set(key, (left.get(key) ?? 0) + 1)
  return after.flatMap(({ key, text }) => {
    const n = left.get(key) ?? 0
    left.set(key, n - 1)
    return n <= 0 ? [text] : []
  })
}

/** What every kind of change lists, before anything is found. */
const NOTHING = {
  statesAdded: [],
  statesRemoved: [],
  transitionsAdded: [],
  transitionsRemoved: [],
  newlyUnreachable: [],
  newlyUnresolved: [],
  statesChanged: [],
  behaviorChanged: []
} satisfies Partial<ReviewMachine>

const unreachableIn = (graph: MachineGraph) => [...unreachableStates(graph)].map((id) => short(graph, id))
const unresolvedIn = (graph: MachineGraph) =>
  graph.unresolved.map((found) => `${short(graph, found.source)} --${found.label}--> ?`)

/** What each state is, by short id. */
function detailsOf(graph: MachineGraph) {
  const parents = parentsOf(graph.root)
  return new Map(
    allStates(graph.root).map((state) => {
      const parent = parents.get(state.id)
      const details = {
        // The root's is the machine's name.
        key: parent && state.key,
        kind: state.kind,
        initial: state.initial && short(graph, state.initial),
        parent: parent === undefined || parent === graph.root.id ? "the top level" : short(graph, parent)
      }
      return [short(graph, state.id), details] as const
    })
  )
}

/** States in both versions that moved, were renamed, or became another kind of state. */
function statesChanged(before: MachineGraph, after: MachineGraph): ReadonlyArray<string> {
  const was = detailsOf(before)
  return [...detailsOf(after)].flatMap(([state, to]) => {
    const from = was.get(state)
    if (from === undefined) return []
    return [
      ...(from.parent === to.parent ? [] : [`${state}: moved from ${from.parent} to ${to.parent}`]),
      ...(from.key === to.key ? [] : [`${state}: renamed from ${from.key} to ${to.key}`]),
      ...(from.kind === to.kind ? [] : [`${state}: ${from.kind} → ${to.kind}`]),
      ...(from.initial === to.initial ? [] : [`${state}: initial ${from.initial ?? "none"} → ${to.initial ?? "none"}`])
    ]
  })
}

/** One machine in both versions. */
function compare(before: MachineGraph, after: MachineGraph): ReviewMachine {
  const states = (graph: MachineGraph) =>
    allStates(graph.root)
      .slice(1)
      .map((state) => short(graph, state.id))
  const was = behaviorOf(before)
  const found = {
    statesAdded: minus(states(after), states(before)),
    statesRemoved: minus(states(before), states(after)),
    transitionsAdded: minusByKey(transitionsOf(after), transitionsOf(before)),
    transitionsRemoved: minusByKey(transitionsOf(before), transitionsOf(after)),
    newlyUnreachable: minus(unreachableIn(after), unreachableIn(before)),
    newlyUnresolved: minus(unresolvedIn(after), unresolvedIn(before)),
    statesChanged: statesChanged(before, after),
    behaviorChanged: [
      ...[...behaviorOf(after)].flatMap(([place, now]) => {
        const then = was.get(place)
        return then === undefined || then === now ? [] : [`${place}: ${then} → ${now}`]
      }),
      ...reordered(before, after)
    ]
  }
  const told = Object.values(found).flat()
  const diff = { ...found, behaviorChanged: [...found.behaviorChanged, ...unexplained(before, after, told)] }
  const sizes = { id: after.id, before: sizeOf(before), after: sizeOf(after) }
  if (Object.values(diff).every((list) => list.length === 0)) return { ...sizes, kind: "unchanged", ...diff }
  const { graph, changes } = diffGraphs(before, after)
  const added = allStates(after.root).flatMap((state) =>
    changes.get(state.id) === "added" ? [short(after, state.id)] : []
  )
  return {
    ...sizes,
    kind: "changed",
    ...diff,
    mermaid: toMermaid(graph, new Set(added), new Set(diff.newlyUnreachable), changes),
    definition: after.definitionJson,
    baseDefinition: before.definitionJson
  }
}

function addedMachine(graph: MachineGraph): ReviewMachine {
  const newlyUnreachable = unreachableIn(graph)
  return {
    ...NOTHING,
    id: graph.id,
    kind: "added",
    after: sizeOf(graph),
    newlyUnreachable,
    newlyUnresolved: unresolvedIn(graph),
    mermaid: toMermaid(graph, new Set(), new Set(newlyUnreachable)),
    definition: graph.definitionJson
  }
}

/** Machines `before` and `after` paired by id; a machine on one side only is added or removed. */
export function diffMachines(
  before: ReadonlyArray<MachineGraph>,
  after: ReadonlyArray<MachineGraph>
): ReadonlyArray<ReviewMachine> {
  const remaining = [...before]
  const machines = after.map((now) => {
    const index = remaining.findIndex((was) => was.id === now.id)
    const [was] = index === -1 ? [] : remaining.splice(index, 1)
    return was === undefined ? addedMachine(now) : compare(was, now)
  })
  const removed = remaining.map((was): ReviewMachine => ({
    ...NOTHING,
    id: was.id,
    kind: "removed",
    before: sizeOf(was)
  }))
  return [...machines, ...removed]
}
