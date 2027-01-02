/** What the `show-statechart` tool takes and returns: shared by the server and the view that draws the result. */
import { Schema } from "effect"

/** The chart's looks, by name. */
export const Preset = Schema.Literals([
  "pine",
  "ink",
  "paper",
  "blueprint",
  "contrast",
  "mono",
  "dusk",
  "ocean",
  "rose"
])

export const ChartInput = Schema.Struct({
  definition: Schema.Record(Schema.String, Schema.Json).annotate({
    description:
      "The machine as XState MachineJSON: { id, initial, states: { name: { on: { EVENT: { target } } } } }. Data only: a definition with @code or @expr is refused."
  }),
  state: Schema.optionalKey(
    Schema.String.annotate({ description: "The state to open in, as its path: payment.processing." })
  ),
  events: Schema.optionalKey(
    Schema.Array(Schema.String).annotate({ description: "Event types to send before the chart shows, in order." })
  ),
  caption: Schema.optionalKey(Schema.String.annotate({ description: "A line under the chart saying what it shows." })),
  details: Schema.optionalKey(
    Schema.Record(Schema.String, Schema.Json).annotate({
      description:
        "What is known about the run the chart shows, by name: an order, a trace id, who it is for. They are listed under the chart; a web address becomes a link, and { text, href, copy: true } gives a value its own words, a link and a copy button."
    })
  ),
  stateDetails: Schema.optionalKey(
    Schema.Record(Schema.String, Schema.Record(Schema.String, Schema.Json)).annotate({
      description:
        "The same for single states, by state name: how long one took, how often it was tried. Listed beside the state when the reader points at it."
    })
  ),
  base: Schema.optionalKey(
    Schema.Record(Schema.String, Schema.Json).annotate({
      description:
        "An earlier version of the machine, as MachineJSON, to show a change: what the definition added is marked, and what it dropped is drawn back in as removed."
    })
  ),
  walkthrough: Schema.optionalKey(
    Schema.Array(
      Schema.Struct({
        event: Schema.String.annotate({ description: "The event type this step sends." }),
        note: Schema.optionalKey(Schema.String.annotate({ description: "What the step shows, in a sentence." }))
      })
    ).annotate({
      description: "A guided tour: the reader steps or plays through these events, each with its note under the chart."
    })
  ),
  preset: Schema.optionalKey(
    Preset.annotate({ description: "A look for the chart. Leave it out unless the reader asked for one." })
  ),
  direction: Schema.optionalKey(
    Schema.Literals(["right", "down"]).annotate({ description: "Which way the chart flows. Left out, it picks." })
  )
})

export const ChartOutput = Schema.Struct({
  definition: Schema.Record(Schema.String, Schema.Json),
  state: Schema.optionalKey(Schema.String),
  events: Schema.optionalKey(Schema.Array(Schema.String)),
  caption: Schema.optionalKey(Schema.String),
  details: Schema.optionalKey(Schema.Record(Schema.String, Schema.Json)),
  stateDetails: Schema.optionalKey(Schema.Record(Schema.String, Schema.Record(Schema.String, Schema.Json))),
  base: Schema.optionalKey(Schema.Record(Schema.String, Schema.Json)),
  walkthrough: Schema.optionalKey(
    Schema.Array(Schema.Struct({ event: Schema.String, note: Schema.optionalKey(Schema.String) }))
  ),
  preset: Schema.optionalKey(Preset),
  direction: Schema.optionalKey(Schema.Literals(["right", "down"])),
  /** The chart in words: what a host that can't draw the view, and the model itself, read. */
  description: Schema.String,
  id: Schema.String,
  states: Schema.Number,
  transitions: Schema.Number,
  unreachable: Schema.Array(Schema.String)
})

/** A schema as MCP wants it: one that validates and also describes itself as JSON Schema. */
export const contract = <S extends Schema.Codec<unknown, unknown>>(schema: S) => ({
  "~standard": {
    ...Schema.toStandardJSONSchemaV1(schema)["~standard"],
    ...Schema.toStandardSchemaV1(schema)["~standard"]
  }
})
