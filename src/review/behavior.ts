/** What a machine does beyond its shape: conditions, timers, actions and everything else written on a state. */
import { field, isJsonArray, isJsonObject, toJson } from "../machine/json"
import { allStates } from "../machine/graph"
import { essence } from "./essence"
import { placeOf, short } from "./names"

import type { MachineGraph, StateGraphNode } from "../machine/graph"
import type { Json } from "../machine/json"

/**
 * What a machine does at each place in it, by place. Names and conditions only, as far as they can be read: what an
 * unnamed action does, or how a transition updates the context, isn't here.
 */
export function behaviorOf(graph: MachineGraph): ReadonlyMap<string, string> {
  const behavior = new Map<string, string>()
  for (const edge of graph.edges) {
    const key = placeOf(graph, edge)
    const does = [edge.kind === "after" && edge.label, edge.guard && `when ${edge.guard}`]
    const text = does.filter(Boolean).join(" ") || "no condition"
    const other = behavior.get(key)
    behavior.set(key, other === undefined ? text : `${other}, or ${text}`)
  }
  const named = (names: ReadonlyArray<string> | undefined) =>
    names === undefined ? "nothing" : names.join(", ") || "an unnamed action"
  for (const state of allStates(graph.root)) {
    const at = short(graph, state.id)
    behavior.set(`${at} on entry`, named(state.entry))
    behavior.set(`${at} on exit`, named(state.exit))
    if (state.fallback) behavior.set(`${at} falls back to`, state.fallback.map((to) => short(graph, to)).join(", "))
    behavior.set(`${at} invokes`, state.invokes.join(", ") || "nothing")
  }
  return behavior
}

/** Where each event leads, in the order its branches are tried: the first whose condition holds is taken. */
function branchesOf(graph: MachineGraph): ReadonlyMap<string, ReadonlyArray<string>> {
  const branches = new Map<string, ReadonlyArray<string>>()
  for (const { source, label, target, guard } of graph.branches) {
    const place = `${short(graph, source)} --${label}-->`
    const branch = `${short(graph, target)}${guard === undefined ? "" : ` when ${guard}`}`
    branches.set(place, [...(branches.get(place) ?? []), branch])
  }
  return branches
}

/** Events whose branches, of those in both versions, are now tried in another order. */
export function reordered(before: MachineGraph, after: MachineGraph): ReadonlyArray<string> {
  const old = branchesOf(before)
  return [...branchesOf(after)].flatMap(([place, are]) => {
    const were = old.get(place) ?? []
    const was = were.filter((branch) => are.includes(branch)).join(", then ")
    const now = are.filter((branch) => were.includes(branch)).join(", then ")
    return was === now ? [] : [`${place} tries: ${was} → ${now}`]
  })
}

/** Not what a machine does: what it is called, said about it, or compared elsewhere. */
const APART = new Set(["id", "type", "states", "description", "meta", "schemas", "version"])

/** Data the machine works with, where a `description` is a value like any other. */
const DATA = new Set(["context", "input", "output", "params"])

/** A transition, action or invoke without what is only said about it. */
function undescribed(value: Json | undefined): Json | undefined {
  if (isJsonArray(value)) return value.map((item) => undescribed(item) ?? null)
  if (!isJsonObject(value)) return value
  return Object.fromEntries(
    Object.entries(value).flatMap(([key, inner]) =>
      key === "description" || key === "meta" ? [] : [[key, DATA.has(key) ? inner : (undescribed(inner) ?? null)]]
    )
  )
}

/**
 * Everything written on each state, by place, with what the other checks would call a change there. What can be read
 * from code is limited, so this is what keeps a change nobody could name from passing as none.
 */
function definitionsOf(graph: MachineGraph) {
  const places = new Map<string, { readonly state: string; readonly told: string; readonly text: string }>()
  const visit = (node: StateGraphNode, json: Json | undefined) => {
    if (!isJsonObject(json)) return
    const state = short(graph, node.id)
    const add = (place: string, told: string, value: Json | undefined) => {
      const text = JSON.stringify(DATA.has(place) ? value : undescribed(value), (key, inner) =>
        key === "@code" ? essence(String(inner)) : inner
      )
      places.set(`${state} ${place}`, { state, told: `${state} ${told}`, text })
    }
    for (const [key, value] of Object.entries(json)) {
      if (APART.has(key)) continue
      if (key === "on" && isJsonObject(value))
        for (const [event, slot] of Object.entries(value)) add(`--${event}-->`, `--${event}-->`, slot)
      else if (key === "always") add("--always-->", "--always-->", value)
      else if (key === "after") add("timers", "--after", value)
      else if (key === "entry" || key === "exit") add(`on ${key}`, `on ${key}`, value)
      else if (key === "invoke") add("invokes", "invokes", value)
      else if (key === "initial") {
        // Where it starts is compared as a target. This is what it is given there.
        if (isJsonObject(value) && Object.keys(value).some((part) => part !== "target"))
          add(key, key, Object.fromEntries(Object.entries(value).filter(([part]) => part !== "target")))
      } else add(key, key, value)
    }
    for (const child of node.children) visit(child, field(field(json, "states"), child.key))
  }
  visit(graph.root, toJson(JSON.parse(graph.definitionJson)))
  return places
}

/** Places in both versions that differ, where nothing in `told` says how. */
export function unexplained(
  before: MachineGraph,
  after: MachineGraph,
  told: ReadonlyArray<string>
): ReadonlyArray<string> {
  const [was, now] = [definitionsOf(before), definitionsOf(after)]
  const inBoth = new Set(allStates(after.root).map((state) => short(after, state.id)))
  const old = new Set(allStates(before.root).map((state) => short(before, state.id)))
  return [...new Set([...now.keys(), ...was.keys()])].flatMap((place) => {
    const written = now.get(place) ?? was.get(place)
    if (written === undefined || !inBoth.has(written.state) || !old.has(written.state)) return []
    if (was.get(place)?.text === now.get(place)?.text) return []
    return told.some((text) => text.startsWith(written.told)) ? [] : [`${place}: its definition changed`]
  })
}
