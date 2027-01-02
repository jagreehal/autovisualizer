/**
 * Turns a live xstate v6 machine into a plain, serializable graph the canvas
 * can lay out. Runs in the worker, where the machine object lives.
 *
 * v6 transition functions (`on: { submit: ({ event }) => ({ target: 'x' }) }`)
 * have no static target, so `toDirectedGraph` drops them. `machineToJSON` keeps
 * their source as `@code` text; we read literal `target: '...'` strings out of it,
 * mark those edges as `inferred`, and report functions with none in `unresolved`.
 */
import { actionNames, guardAt, tidy } from "./code"
import { Predicate, Schema } from "effect"
import { machineToJSON } from "xstate"

import { field, isJsonArray, isJsonObject, isString, toJson } from "./json"

import type { Json } from "./json"
import type { AnyEventObject, AnyStateMachine, AnyStateNode, AnyTransitionDefinition } from "xstate"

export const StateKind = Schema.Literals(["atomic", "compound", "parallel", "final", "history", "choice"])

/** Where a state is written, from its `meta.location`: what a tool that reads machines out of source leaves there. */
export const SourceLocation = Schema.Struct({ path: Schema.String, line: Schema.Number, column: Schema.Number })
export type SourceLocation = typeof SourceLocation.Type

export interface StateGraphNode {
  readonly id: string
  readonly key: string
  readonly kind: typeof StateKind.Type
  readonly initial: string | undefined
  readonly invokes: ReadonlyArray<string>
  /** What runs as the machine enters the state: the names that could be read, empty when none could. */
  readonly entry: ReadonlyArray<string> | undefined
  /** What runs as the machine leaves it. */
  readonly exit: ReadonlyArray<string> | undefined
  readonly tags: ReadonlyArray<string>
  readonly description: string | undefined
  readonly location?: SourceLocation | undefined
  /** Where a history state leads the first time, with nothing to go back to. */
  readonly fallback?: ReadonlyArray<string> | undefined
  readonly children: ReadonlyArray<StateGraphNode>
}

export const StateGraphNode: Schema.Codec<StateGraphNode> = Schema.Struct({
  id: Schema.String,
  key: Schema.String,
  kind: StateKind,
  initial: Schema.UndefinedOr(Schema.String),
  invokes: Schema.Array(Schema.String),
  entry: Schema.UndefinedOr(Schema.Array(Schema.String)),
  exit: Schema.UndefinedOr(Schema.Array(Schema.String)),
  tags: Schema.Array(Schema.String),
  description: Schema.UndefinedOr(Schema.String),
  location: Schema.optional(SourceLocation),
  fallback: Schema.optional(Schema.Array(Schema.String)),
  children: Schema.Array(Schema.suspend((): Schema.Codec<StateGraphNode> => StateGraphNode))
})

export const EdgeKind = Schema.Literals(["event", "always", "after", "done", "error"])

export const StateGraphEdge = Schema.Struct({
  id: Schema.String,
  source: Schema.String,
  target: Schema.String,
  /** JSON of the event that takes this edge; `undefined` for eventless (`always`) edges. */
  eventJson: Schema.UndefinedOr(Schema.String),
  label: Schema.String,
  /** Which invoked actor finished or failed: the id it was given, and its number among those of its name when several. */
  actor: Schema.optional(
    Schema.Struct({ id: Schema.UndefinedOr(Schema.String), twin: Schema.UndefinedOr(Schema.Number) })
  ),
  kind: EdgeKind,
  /** Target read from a transition function body rather than the config. */
  inferred: Schema.Boolean,
  /** 1-based branch number, when one event can go several ways that need telling apart. */
  branch: Schema.UndefinedOr(Schema.Number),
  /** The condition this target is taken under, read from the transition function: `context.n > 2`, or `else`. */
  guard: Schema.UndefinedOr(Schema.String),
  /** What the event means, as its author describes the transition. */
  description: Schema.optional(Schema.String)
})
export type StateGraphEdge = typeof StateGraphEdge.Type

export const UnresolvedTransition = Schema.Struct({
  source: Schema.String,
  label: Schema.String
})

/** A target of a transition. Those of one `way` are entered together; the ways are tried in the order they are listed. */
export const Branch = Schema.Struct({
  source: Schema.String,
  label: Schema.String,
  kind: EdgeKind,
  target: Schema.String,
  /** Undefined when the transition has no target, and the machine stays where it is. */
  way: Schema.UndefinedOr(Schema.String),
  guard: Schema.UndefinedOr(Schema.String)
})

export const MachineGraph = Schema.Struct({
  id: Schema.String,
  root: StateGraphNode,
  edges: Schema.Array(StateGraphEdge),
  unresolved: Schema.Array(UnresolvedTransition),
  branches: Schema.Array(Branch),
  /** The machine as XState's MachineJSON, pretty-printed, for export. */
  definitionJson: Schema.String
})
export type MachineGraph = typeof MachineGraph.Type

/** The actions in a MachineJSON `entry` or `exit` slot, by the names that can be read from them. */
function actionsIn(slot: Json | undefined): Array<string> | undefined {
  if (slot === undefined || slot === null) return undefined
  // In the order they run.
  const named = (value: Json): Array<string> => {
    if (isString(value)) return [value]
    if (isJsonArray(value)) return value.flatMap(named)
    const type = isJsonObject(value) ? value["type"] : undefined
    return isString(type) ? [type] : codeSources(value).flatMap(actionNames)
  }
  return isJsonArray(slot) && slot.length === 0 ? undefined : named(slot)
}

const isLocation = Schema.is(
  Schema.Struct({
    filePath: Schema.String,
    line: Schema.Int.check(Schema.isGreaterThan(0)),
    column: Schema.optionalKey(Schema.Number)
  })
)

/** A state's `meta.location`, or undefined when it has none or one that can't be used. */
function locationOf(stateJson: Json | undefined): SourceLocation | undefined {
  const location = field(field(stateJson, "meta"), "location")
  if (!isLocation(location)) return undefined
  return { path: location.filePath, line: location.line, column: location.column ?? 1 }
}

/** What an invoked actor goes by: the name it was registered under, its logic's own, or the invoke's id. */
const invokeName = ({ src, logic, id }: AnyStateNode["invoke"][number]) =>
  src ?? (Predicate.hasProperty(logic, "id") && isString(logic.id) ? logic.id : id)

function toNode(stateNode: AnyStateNode, jsonOf: (node: AnyStateNode) => Json | undefined): StateGraphNode {
  const children = Object.values(stateNode.states).map((child) => toNode(child, jsonOf))
  const hasInitial = stateNode.type === "compound"
  return {
    id: stateNode.id,
    key: stateNode.key,
    kind: stateNode.type,
    initial: hasInitial ? stateNode.initial.target?.[0]?.id : undefined,
    invokes: stateNode.invoke.map(invokeName),
    entry: actionsIn(field(jsonOf(stateNode), "entry")),
    exit: actionsIn(field(jsonOf(stateNode), "exit")),
    tags: [...stateNode.tags],
    description: stateNode.description,
    location: locationOf(jsonOf(stateNode)),
    ...(stateNode.type === "history" && {
      fallback: targetsIn(field(jsonOf(stateNode), "target")).flatMap(
        (target) => resolveTarget(stateNode.machine, stateNode, target)?.id ?? []
      )
    }),
    children
  }
}

/** The event that takes `transition`: its type plus the payload pattern it matches (timer, actor id). */
export function eventFor(transition: AnyTransitionDefinition): AnyEventObject {
  return { type: String(transition.eventType), ...transition.matches }
}

export function describe(source: AnyStateNode, transition: AnyTransitionDefinition) {
  const eventType = String(transition.eventType)
  const actorId = transition.matches?.actorId
  const invoked = source.invoke.find((invoke) => invoke.id === actorId)
  const name = invoked === undefined ? actorId : invokeName(invoked)
  switch (eventType) {
    case "":
      return { kind: "always", label: "always" } as const
    case "xstate.after":
      return { kind: "after", label: `after ${transition.matches?.delay}ms` } as const
    case "xstate.done.actor":
      return { kind: "done", label: `done: ${name}` } as const
    case "xstate.error.actor":
      return { kind: "error", label: `error: ${name}` } as const
    case "xstate.done.state":
      return { kind: "done", label: "onDone" } as const
    default:
      return { kind: "event", label: eventType } as const
  }
}

/** Whether an invoked actor finishing or failing takes `transition`. Any other event can match an `actorId` of its own. */
const isFromActor = ({ eventType }: AnyTransitionDefinition) =>
  eventType === "xstate.done.actor" || eventType === "xstate.error.actor"

/** The invoked actor `transition` answers. */
function actorOf(source: AnyStateNode, transition: AnyTransitionDefinition): StateGraphEdge["actor"] {
  if (!isFromActor(transition)) return undefined
  const at = source.invoke.findIndex((invoke) => invoke.id === transition.matches?.actorId)
  const invoked = source.invoke[at]
  if (invoked === undefined) return undefined
  const twins = source.invoke.filter((invoke) => invokeName(invoke) === invokeName(invoked))
  return {
    // XState makes one up from the state and the invoke's place in it, which changes as either does.
    id: invoked.id === `${source.id}:${at}` ? undefined : invoked.id,
    twin: twins.length > 1 ? twins.indexOf(invoked) + 1 : undefined
  }
}

/** Every `@code` source inside a MachineJSON value. */
function codeSources(value: Json | undefined): Array<string> {
  if (isJsonArray(value)) return value.flatMap(codeSources)
  if (!isJsonObject(value)) return []
  const code = value["@code"]
  return [...(isString(code) ? [code] : []), ...Object.values(value).flatMap(codeSources)]
}

/** The MachineJSON slot that holds `transition`, inside its state's JSON. */
function slotFor(stateJson: Json | undefined, source: AnyStateNode, transition: AnyTransitionDefinition) {
  const type = String(transition.eventType)
  switch (type) {
    case "":
      return field(stateJson, "always")
    case "xstate.after":
      return field(field(stateJson, "after"), String(transition.matches?.delay))
    case "xstate.done.state":
      return field(stateJson, "onDone")
    case "xstate.done.actor":
    case "xstate.error.actor": {
      const index = source.invoke.findIndex((invoke) => invoke.id === transition.matches?.actorId)
      const invokes = field(stateJson, "invoke")
      const invoke = isJsonArray(invokes) ? invokes[index] : invokes
      return field(invoke, type === "xstate.done.actor" ? "onDone" : "onError")
    }
    default:
      return field(field(stateJson, "on"), type)
  }
}

/** Which of its state's lists `transition` is written in: one for each event, whatever data it matches, delay and actor. */
function listOf(transition: AnyTransitionDefinition): string {
  const { eventType, matches } = transition
  if (eventType === "xstate.after") return `${eventType} ${matches?.delay}`
  return isFromActor(transition) ? `${eventType} ${matches?.actorId}` : String(eventType)
}

/** A target as it is written: one state, or several when a transition enters more than one region. */
const targetsIn = (target: Json | undefined): ReadonlyArray<string> =>
  isString(target) ? [target] : isJsonArray(target) ? target.filter(isString) : []

/** The guard a definition writes on a transition: its name and parameters, or its expression. */
function guardIn(transition: Json | undefined): string | undefined {
  const guard = field(transition, "guard")
  if (guard === undefined) return undefined
  const text = field(guard, "type") ?? field(guard, "@expr") ?? field(guard, "@code") ?? guard
  const params = field(guard, "params")
  return `${isString(text) ? tidy(text) : JSON.stringify(text)}${params === undefined ? "" : ` ${JSON.stringify(params)}`}`
}

const LITERAL = /(["'`])([^"'`$]+)\1/g
const LITERAL_TARGET = /\btarget\s*:\s*((["'`])[^"'`$]+\2|\[[^\]]*\])/g

// Reads literal targets from the transition function's source text, each with the way out it belongs to: one way can
// enter several states. A target built from a variable or helper is listed in `unresolved` instead.
const literalTargets = (sources: ReadonlyArray<string>) =>
  sources.flatMap((source, at) =>
    [...source.matchAll(LITERAL_TARGET)].flatMap((match) =>
      [...(match[1] ?? "").matchAll(LITERAL)].map((literal) => ({
        target: literal[2] ?? "",
        guard: guardAt(source, match.index),
        way: `${at}:${match.index}`
      }))
    )
  )

/** Resolve a target string the way xstate does: `#id`, `.child`, or a sibling path. */
function resolveTarget(machine: AnyStateMachine, source: AnyStateNode, target: string): AnyStateNode | undefined {
  const walk = (from: AnyStateNode | undefined, path: string) =>
    path.split(".").reduce<AnyStateNode | undefined>((node, key) => (key === "" ? node : node?.states[key]), from)
  try {
    if (target.startsWith("#")) {
      const [id = "", ...rest] = target.slice(1).split(".")
      return walk(machine.getStateNodeById(id), rest.join("."))
    }
    if (target.startsWith(".")) return walk(source, target.slice(1))
    return walk(source.parent ?? machine.root, target)
  } catch {
    return undefined
  }
}

export function allNodes(stateNode: AnyStateNode): Array<AnyStateNode> {
  return [stateNode, ...Object.values(stateNode.states).flatMap(allNodes)]
}

/** The transitions of a state in edge-id order: event transitions, then eventless ones. */
export function transitionsOf(source: AnyStateNode): Array<AnyTransitionDefinition> {
  return [...[...source.transitions.values()].flat(), ...(source.always ?? [])]
}

/**
 * A transition's id: every edge drawn for it has an id of `<this>:<target number>`. Taken
 * transitions come back resolved (a function's target filled in); `definition` is the original.
 */
export function transitionId(transition: AnyTransitionDefinition): string {
  const definition = transition.definition ?? transition
  return `${definition.source.id}:${transitionsOf(definition.source).indexOf(definition)}`
}

/** The id of the transition an edge is drawn for: see `transitionId`. */
export const transitionOf = (edge: StateGraphEdge) => edge.id.slice(0, edge.id.lastIndexOf(":"))

/** Names the one way out an edge belongs to. A way that enters several states has an edge for each. */
export const wayOf = (edge: StateGraphEdge) => `${transitionOf(edge)} ${edge.branch}`

/**
 * Branch numbers, by edge id, for the edges of one event: given when two of its ways go to the same state, since their
 * conditions alone may look the same once cut short.
 */
function numbersFor(edges: ReadonlyArray<StateGraphEdge>): Array<readonly [string, number]> {
  const ways = [...new Set(edges.map(wayOf))]
  const targets = new Set(edges.map((edge) => edge.target))
  // A way goes to each of its states once, so a target left over is one that two ways share.
  if (ways.length === 1 || edges.length === targets.size) return []
  return edges.map((edge) => [edge.id, ways.indexOf(wayOf(edge)) + 1] as const)
}

/** `name` is the exported binding, used when the machine has no `id`. */
export function toMachineGraph(machine: AnyStateMachine, name: string | undefined): MachineGraph {
  const edges: Array<StateGraphEdge> = []
  /** The edges of each event, by the list it is written in. */
  const events = new Map<string, Array<StateGraphEdge>>()
  const unresolved: Array<typeof UnresolvedTransition.Type> = []
  const branches: Array<typeof Branch.Type> = []
  // XState's own definition contract: transition functions appear as `@code` source text,
  // for machines written in code and machines loaded with machineFromJSON alike.
  const definition = toJson(machineToJSON(machine))
  const stateJson = (node: AnyStateNode) =>
    node.path.reduce<Json | undefined>((json, key) => field(field(json, "states"), key), definition)

  for (const source of allNodes(machine.root)) {
    /** How many transitions have been read from each of the state's lists. */
    const read = new Map<string, number>()
    transitionsOf(source).forEach((transition, index) => {
      const { kind, label } = describe(source, transition)
      const eventJson = kind === "always" ? undefined : JSON.stringify(eventFor(transition))
      const list = listOf(transition)
      const event = events.get(`${source.id} ${list}`) ?? []
      events.set(`${source.id} ${list}`, event)
      const push = (target: AnyStateNode, inferred: boolean, n: number, branch: number | undefined, guard?: string) => {
        const edge: StateGraphEdge = {
          id: `${source.id}:${index}:${n}`,
          source: source.id,
          target: target.id,
          eventJson,
          label,
          actor: actorOf(source, transition),
          kind,
          inferred,
          branch,
          guard,
          description: transition.description
        }
        edges.push(edge)
        event.push(edge)
      }

      const slot = slotFor(stateJson(source), source, transition)
      const at = read.get(list) ?? 0
      read.set(list, at + 1)
      const written = isJsonArray(slot) ? slot[at] : slot
      const go = (targets: ReadonlyArray<AnyStateNode>, stays = false) => {
        const guard = guardIn(written)
        targets.forEach((target, n) => {
          branches.push({
            source: source.id,
            label,
            kind,
            target: target.id,
            way: stays ? undefined : `${source.id}:${index}`,
            guard
          })
          push(target, false, n, undefined, guard)
        })
      }
      // A targetless transition stays in its state: draw it as a self-loop.
      if (transition.to === undefined) return go(transition.target ?? [source], transition.target === undefined)
      // XState makes a function of a definition's transition that has actions or sets context. Its target is still data.
      if (isJsonObject(written) && !("@code" in written) && !("@expr" in written)) {
        const names = targetsIn(written["target"])
        if (names.length === 0) return go([source], true)
        return go(names.flatMap((name) => resolveTarget(machine, source, name) ?? []))
      }
      const targets = literalTargets(codeSources(written)).flatMap(({ target, guard, way }) => {
        const node = resolveTarget(machine, source, target)
        return node ? [{ node, guard, way }] : []
      })
      if (targets.length === 0) unresolved.push({ source: source.id, label })
      for (const { node, guard, way } of targets)
        branches.push({ source: source.id, label, kind, target: node.id, way: `${source.id}:${index}:${way}`, guard })
      // A target written twice is drawn once, under every condition that leads there.
      const distinct = targets.filter((found, at) => targets.findIndex(({ node }) => node === found.node) === at)
      const ways = [...new Set(distinct.map(({ way }) => way))]
      distinct.forEach(({ node, way }, n) => {
        const guards = targets.flatMap((found) => (found.node === node ? [found.guard] : []))
        const guard = guards.includes(undefined) ? undefined : [...new Set(guards)].join(", or ")
        push(node, true, n, ways.length > 1 ? ways.indexOf(way) + 1 : undefined, guard)
      })
    })
  }

  const numbers = new Map([...events.values()].flatMap(numbersFor))
  return {
    id: machine.id || name || "machine",
    root: toNode(machine.root, stateJson),
    edges: edges.map((edge) => ({ ...edge, branch: numbers.get(edge.id) ?? edge.branch })),
    unresolved,
    branches,
    definitionJson: JSON.stringify(definition, null, 2)
  }
}

/** `state` and every state inside it, parents before their children. */
export const allStates = (state: StateGraphNode): Array<StateGraphNode> => [state, ...state.children.flatMap(allStates)]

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

/** Each state's parent, by id. The root has none. */
export const parentsOf = (root: StateGraphNode): ReadonlyMap<string, string> =>
  new Map(allStates(root).flatMap((state) => state.children.map((child) => [child.id, state.id] as const)))
