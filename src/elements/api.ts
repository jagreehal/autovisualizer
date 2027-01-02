/**
 * The parts of the element's API that aren't props: its methods, its CSS parts and the state it reports. The props,
 * attributes and events are read from StatechartProps by the build; vite.embed.config.ts adds these to the typings
 * (embed.d.ts) and the manifest (custom-elements.json), so an editor and the reference docs know all of it.
 */
export interface ApiMethod {
  readonly name: string
  /** As TypeScript, with the types embed.d.ts exports. */
  readonly signature: string
  readonly returns: string
  readonly description: string
}

export const METHODS: ReadonlyArray<ApiMethod> = [
  {
    name: "whenReady",
    signature: "whenReady(): Promise<AutoVisualizer_ChartState>",
    returns: "Promise<ChartState>",
    description:
      "Resolves once the chart has drawn its machine, with where the machine is; rejects with the error the chart shows instead. Loads a chart that was waiting to be scrolled to."
  },
  {
    name: "getState",
    signature: "getState(): AutoVisualizer_ChartState",
    returns: "ChartState",
    description: "Where the machine is: its active states, the events it accepts now, its context. After whenReady()."
  },
  {
    name: "send",
    signature:
      "send(event: string | { type: string; [key: string]: AutoVisualizer_JsonValue }): Promise<AutoVisualizer_ChartState & { handled: boolean }>",
    returns: "Promise<ChartState & { handled: boolean }>",
    description:
      "Send the chart's machine one event, as a click on the chart does. `handled` is false when no state took it. Waits for the chart to draw."
  },
  {
    name: "reset",
    signature: "reset(): Promise<AutoVisualizer_ChartState>",
    returns: "Promise<ChartState>",
    description: "Put the machine back where the chart opened. Waits for the chart to draw."
  },
  {
    name: "describe",
    signature: "describe(): string",
    returns: "string",
    description:
      "The chart in words: a summary, then a line per state with where each event leads. The same text screen readers get. After whenReady()."
  },
  {
    name: "follow",
    signature:
      "follow(actor: { getPersistedSnapshot(): object; subscribe(listener: () => void): { unsubscribe(): void }; send(event: AutoVisualizer_JsonObject): void }): () => void",
    returns: "() => void",
    description:
      "Show where a running XState actor is, and send it the events clicked on the chart. Returns a function that stops following. Callable straight away: it starts when the chart has drawn."
  },
  {
    name: "toAnimatedSvg",
    signature:
      'toAnimatedSvg(options?: { title?: string; stepMs?: number; direction?: "right" | "down" }): Promise<string>',
    returns: "Promise<string>",
    description:
      "The walkthrough as one self-contained SVG that steps through itself, for a README or anywhere scripts don't run. Waits for the chart to draw."
  },
  {
    name: "getSteps",
    signature: "getSteps(): ReadonlyArray<AutoVisualizer_NarrationStep>",
    returns: "ReadonlyArray<NarrationStep>",
    description: "Every walkthrough step's text, to record narration clips ahead of time. After whenReady()."
  },
  {
    name: "getRun",
    signature:
      "getRun(): ReadonlyArray<{ event?: AutoVisualizer_JsonObject; active: ReadonlyArray<string>; value: AutoVisualizer_JsonValue }>",
    returns: "ReadonlyArray<RunStep>",
    description:
      "What the reader has done: where the machine started, then each event it took and where that left it, to keep, replay or write a test from. After whenReady()."
  },
  {
    name: "checkContrast",
    signature:
      'checkContrast(only?: "failing" | "all"): ReadonlyArray<{ kind: "text" | "line" | "outline" | "icon"; label: string; foreground: string; background: string; ratio: number; required: number }>',
    returns: "ReadonlyArray<ContrastMark>",
    description:
      "What the chart draws now that falls short of WCAG contrast (4.5:1 for text, 3:1 for lines and outlines), measured from the painted colours. Call it in the state to check: hovered, focused, stepped. After whenReady()."
  }
]

export const PARTS = [
  { name: "controls", description: "The buttons over the chart: undo, reset, paths, the key, zoom and layout." },
  { name: "walkthrough", description: "The bar under the chart that steps a walkthrough." },
  { name: "details", description: "The names and values under the chart, from `details`." },
  { name: "state-details", description: "The box beside a state, from `stateDetails`." },
  { name: "caption", description: "The caption under the chart." },
  { name: "loading", description: "The line shown while the machine loads." },
  { name: "error", description: "The message shown in place of a chart that couldn't be drawn." }
] as const

/** `data-chart` on the element: what a page's CSS, and whenReady(), go by. */
export const STATES = ["loading", "ready", "error"] as const
