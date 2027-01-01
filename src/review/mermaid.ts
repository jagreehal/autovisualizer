/** A change to a machine as a Mermaid diagram. */
import { allStates } from "../machine/graph"
import { short } from "./names"

import type { Change } from "../canvas/diff"
import type { MachineGraph, StateGraphNode } from "../machine/graph"

/** A label Mermaid reads as plain text: no quotes, statement ends or comments. */
const mermaidText = (text: string) => text.replace(/\s+/g, " ").replace(/[";%#]/g, "'")

/**
 * The machine as a Mermaid `stateDiagram-v2`, which GitHub renders in comments. The root is
 * the outer box, as on the canvas. States in `added` are green, states in `warn` amber, and what `changes` says was
 * removed is red and dashed. Mermaid can't colour a transition, so a new or removed one starts with its sign.
 */
export function toMermaid(
  graph: MachineGraph,
  added: ReadonlySet<string>,
  warn: ReadonlySet<string>,
  changes: ReadonlyMap<string, Change> = new Map()
) {
  // `added` and `warn` hold short ids, as the diff reports them.
  const ids = new Map(allStates(graph.root).map((state, i) => [short(graph, state.id), `s${i}`]))
  const id = (stateId: string) => ids.get(short(graph, stateId)) ?? "s0"
  const lines = [
    "stateDiagram-v2",
    "  direction LR",
    "  classDef added fill:#dafbe1,stroke:#1a7f37,stroke-width:2px,color:#116329",
    "  classDef warn fill:#fff8c5,stroke:#9a6700,stroke-width:2px,color:#7d4e00",
    "  classDef removed fill:#ffebe9,stroke:#cf222e,stroke-width:2px,stroke-dasharray:5 5,color:#a40e26"
  ]
  const visit = (state: StateGraphNode, indent: string) => {
    const label = `state "${mermaidText(state.key || graph.id)}" as ${id(state.id)}`
    if (state.children.length === 0) {
      lines.push(`${indent}${label}`)
      return
    }
    lines.push(`${indent}${label} {`)
    if (state.initial) lines.push(`${indent}  [*] --> ${id(state.initial)}`)
    for (const child of state.children) visit(child, `${indent}  `)
    for (const child of state.children) {
      if (child.kind === "final") lines.push(`${indent}  ${id(child.id)} --> [*]`)
    }
    lines.push(`${indent}}`)
  }
  lines.push(`  [*] --> ${id(graph.root.id)}`)
  visit(graph.root, "  ")
  // Transitions after every state is declared, so they can cross composite states.
  for (const edge of graph.edges) {
    const change = changes.get(edge.id)
    const when = change && edge.guard ? ` [${mermaidText(edge.guard)}]` : ""
    const sign = change === undefined ? "" : change === "added" ? "+ " : "− "
    lines.push(
      `  ${id(edge.source)} --> ${id(edge.target)}: ${sign}${mermaidText(edge.label)}${when}${edge.inferred ? "?" : ""}`
    )
  }
  for (const [name, set] of [
    ["added", [...added].filter((state) => !warn.has(state))],
    ["warn", warn],
    [
      "removed",
      allStates(graph.root).flatMap((state) => (changes.get(state.id) === "removed" ? [short(graph, state.id)] : []))
    ]
  ] as const) {
    const marked = [...set].map(id)
    if (marked.length > 0) lines.push(`  class ${marked.join(",")} ${name}`)
  }
  return lines.join("\n")
}
