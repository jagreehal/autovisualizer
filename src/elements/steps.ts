/** The events a chart sends, as its attributes and deep links write them. */
import { Effect, Schema } from "effect"

import { isString, JsonEvent } from "@/machine/json"

import type { JsonObject, RunStep, WalkthroughStep } from "./Statechart"
import type { SimView } from "@/machine/simulate"

// The chart made this JSON itself, from the machine's own events.
export const parseEvent = (eventJson: string): JsonObject => JSON.parse(eventJson)
export const runStep = (view: SimView, eventJson?: string): RunStep => ({
  ...(eventJson === undefined ? undefined : { event: parseEvent(eventJson) }),
  active: view.active,
  value: JSON.parse(view.valueJson)
})

export const eventOf = (step: WalkthroughStep) => (isString(step.event) ? { type: step.event } : step.event)

const decodeEvents = Schema.decodeUnknownEffect(
  Schema.fromJsonString(Schema.Array(Schema.Union([Schema.String, JsonEvent])))
)

/** `events` as names (`ADD_ITEM CHECKOUT`), or as a JSON array of names and whole events. */
export const eventsFrom = (events: string) =>
  events.trimStart().startsWith("[")
    ? decodeEvents(events).pipe(
        Effect.map((list) => list.map((event) => (isString(event) ? { type: event } : event))),
        Effect.mapError((cause) => new Error(`The events attribute isn't a list of events: ${cause.message}`))
      )
    : Effect.succeed(
        events
          .split(/\s+/)
          .filter(Boolean)
          .map((type) => ({ type }))
      )

/** The walkthrough step a deep link (`#<id>/<step>`) names for chart `id`, within its `length` steps, if any. */
export const linkedStep = (id: string | undefined, length: number) => {
  if (!id || !location.hash.startsWith(`#${id}/`)) return undefined
  const step = Number(location.hash.slice(id.length + 2))
  return Number.isInteger(step) ? Math.min(Math.max(step, 0), length) : undefined
}

export const notAccepted = (type: string, before: SimView) =>
  `"${type}" isn't accepted in state ${before.valueJson.replace(/\s+/g, " ")}`
