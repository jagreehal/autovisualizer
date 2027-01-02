/** Which transitions of two versions of a machine are the same one. */
import { isJsonArray, isJsonObject } from "../machine/json"

import type { StateGraphEdge } from "@/machine/graph"
import type { Json } from "@/machine/json"

// With its condition: a transition now taken under another one is drawn as it was and as it is.
const placeKey = (edge: StateGraphEdge) => [edge.source, edge.kind, edge.label, edge.target, edge.guard].join("\u0000")

/** `value` with the fields of every object in it in one order, however they were written. */
const inOrder = (value: Json): Json => {
  if (isJsonArray(value)) return value.map(inOrder)
  if (!isJsonObject(value)) return value
  const fields = Object.entries(value).sort(([a], [b]) => (a < b ? -1 : 1))
  return Object.fromEntries(fields.map(([key, inner]) => [key, inOrder(inner)]))
}

/** The event an edge is taken by, without the actor's id: XState makes one up that changes with the machine's. */
function dataOf({ eventJson, actor }: StateGraphEdge): string | undefined {
  if (eventJson === undefined) return undefined
  const event: Record<string, Json> = JSON.parse(eventJson)
  return JSON.stringify(inOrder(actor === undefined ? event : { ...event, actorId: null }))
}

type Alike = (before: StateGraphEdge, after: StateGraphEdge) => boolean

/** Whether two edges answer actors whose labels give different ids: one took the other's place. */
const namedApart: Alike = ({ actor: a }, { actor: b }) =>
  a?.id !== undefined && b?.id !== undefined && a.id !== b.id && (a.twin ?? b.twin) !== undefined

/**
 * The edges left over once every edge has paired off with one in the same place, the surest pairs first: for the same
 * actor and event data, the same named actor, the same data, then in order.
 */
export function unpaired(before: ReadonlyArray<StateGraphEdge>, after: ReadonlyArray<StateGraphEdge>) {
  const places = new Map<string, Array<StateGraphEdge>>()
  for (const edge of before) {
    const place = places.get(placeKey(edge)) ?? []
    place.push(edge)
    places.set(placeKey(edge), place)
  }
  const data = new Map([...before, ...after].map((edge) => [edge, dataOf(edge)]))
  const sameData: Alike = (a, b) => data.get(a) === data.get(b)
  const sameActor: Alike = (a, b) => a.actor?.id === b.actor?.id
  const sameNamedActor: Alike = (a, b) => a.actor?.id !== undefined && sameActor(a, b)
  const surest: ReadonlyArray<Alike> = [
    (a, b) => sameActor(a, b) && sameData(a, b),
    sameNamedActor,
    sameData,
    () => true
  ]

  const pairsOff = (edge: StateGraphEdge, alike: Alike) => {
    const place = places.get(placeKey(edge)) ?? []
    const at = place.findIndex((old) => !namedApart(old, edge) && alike(old, edge))
    if (at >= 0) place.splice(at, 1)
    return at >= 0
  }
  const added = surest.reduce((left, alike) => left.filter((edge) => !pairsOff(edge, alike)), after)
  return { added, removed: [...places.values()].flat() }
}
