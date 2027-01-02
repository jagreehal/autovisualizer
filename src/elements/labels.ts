/** What the chart says in its own voice, outside the drawing. `{name}` is filled in. */
export const LABELS = {
  loading: "Loading statechart…",
  chart: "Statechart of {machine}",
  live: "Live",
  details: "Details",
  walkthrough: "Walkthrough",
  previous: "Previous step",
  next: "Next step",
  play: "Play",
  pause: "Pause",
  start: "Start. Press next to send the first event.",
  moved: "Now in {states}.",
  stayed: "Nothing took that event. Still in {states}."
} as const

/** One of the chart's phrases, with `value` in its blank. */
export type Say = (name: keyof typeof LABELS, value?: string) => string
