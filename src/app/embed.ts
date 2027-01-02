/** The chart as HTML to paste into a page: the machine as data, and the events sent to it as a walkthrough. */
import { Schema } from "effect"

type JsonObject = Readonly<Record<string, typeof Schema.Json.Type>>

const parse = Schema.decodeUnknownSync(Schema.fromJsonString(Schema.Record(Schema.String, Schema.Json)))

/** An event that is only its type is written as the name. */
const eventOf = (eventJson: string) => {
  const event = parse(eventJson)
  return Object.keys(event).length === 1 ? event["type"] : event
}

/** The element's script, at the release this app was built from: tools/pin-version.mjs keeps the version current. */
const LOADER = `<script type="module" src="https://cdn.jsdelivr.net/npm/autovisualizer@0.15.0/public/embed/embed.js"></script>`

/** The walkthrough's bar, under the chart. */
const BAR = 48

/** `height` is the chart's, written on the tag so that the page below it stays put while the script loads. */
export function embedSnippet(
  definitionJson: string,
  sent: ReadonlyArray<string>,
  height: number,
  input?: JsonObject,
  preset?: string
): string {
  const steps = JSON.stringify(sent.map((eventJson) => ({ event: eventOf(eventJson) })))
  // Inside a script element only "<" can end it early; inside the attribute, only its own quote and "&".
  const definition = definitionJson.replaceAll("<", "\\u003c")
  const quoted = (json: string) => `'${json.replaceAll("&", "&amp;").replaceAll("'", "&#39;")}'`
  const walkthrough = sent.length === 0 ? "" : ` walkthrough=${quoted(steps)}`
  const started = input === undefined ? "" : ` input=${quoted(JSON.stringify(input))}`
  const look = preset === undefined ? "" : ` preset="${preset}"`
  return [
    LOADER,
    `<auto-visualizer style="display: flow-root; height: ${height + (sent.length === 0 ? 0 : BAR)}px"${look}${walkthrough}${started}>`,
    // Inside its chart, not by id: a page may hold several versions of one machine.
    `<script type="application/json">`,
    definition,
    `</script>`,
    `</auto-visualizer>`,
    ""
  ].join("\n")
}
