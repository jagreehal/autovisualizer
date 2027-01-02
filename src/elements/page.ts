/**
 * Runs in embed.js itself, before any chart loads (the chart loads lazily, on scroll):
 * sizes the tag so the page doesn't jump, hands each chart the source written inside it,
 * and, on pages that opt in, turns `statechart` code blocks from Markdown into charts.
 */
import { PAGE_TOKENS } from "@/canvas/page-tokens"
import { errorMessage } from "../lib/text"

import type { ContrastMark } from "./contrast"
import type { AnimatedSvgOptions, ChartState, Followable, NarrationStep, RunStep } from "./Statechart"

const TAG = "auto-visualizer"

// `:where` keeps the default at zero specificity, so any page rule wins:
// `auto-visualizer { height: 600px }`. Without one, the chart sets --autoviz-fit to its own height.
// Until the chart's code has loaded, the tag says so in the page's own text colour: `--autoviz-loading` is the
// wording. Anything else the page wrote inside the tag (an image, a sentence) shows in its place, and is what a reader
// without JavaScript keeps; it is hidden once the chart draws.
const style = document.createElement("style")
style.textContent = [
  `:where(${TAG}){display:flow-root;position:relative;height:var(--autoviz-fit,480px)}`,
  `:where(${TAG}:not([data-chart]):not(:has(> :not(script,[data-mountly-embed-root]))))::before{content:var(--autoviz-loading,"Loading statechart…");position:absolute;inset:0;display:grid;place-items:center;font:500 0.8125rem/1 system-ui,sans-serif;opacity:.65;border:1px dashed color-mix(in srgb,currentColor 25%,transparent);border-radius:8px}`,
  // The site's own shadcn tokens, under names the chart's shadow root doesn't declare over.
  `${TAG}[preset="shadcn"]{${PAGE_TOKENS.map((name) => `--autoviz-page-${name}:var(--${name})`).join(";")}}`,
  `${TAG}[data-chart] > :not(script,[data-mountly-embed-root]){display:none}`
].join("")
document.head.append(style)

/** What the chart sets on its element once it has drawn: see Statechart.tsx, which owns each of them. */
interface Drawn {
  getState(): ChartState
  describe(): string
  send(event: string | { type: string }): Promise<ChartState & { handled: boolean }>
  reset(): Promise<ChartState>
  toAnimatedSvg(options?: AnimatedSvgOptions): Promise<string>
  getSteps(): ReadonlyArray<NarrationStep>
  getRun(): ReadonlyArray<RunStep>
  checkContrast(only?: "all" | "failing"): ReadonlyArray<ContrastMark>
  follow(actor: Followable): () => void
}
type Chart = HTMLElement &
  Partial<Drawn> & {
    chartError?: string
    mount?: () => Promise<void>
    settled?: () => Promise<void>
  }

/** The chart's own methods: they are on the element itself once drawn, and only on the prototype (below) until then. */
function drawn(chart: Chart): Drawn {
  const { getState, describe, send, reset, toAnimatedSvg, getSteps, getRun, checkContrast, follow } = chart
  const wait = () => new Error(`<${TAG}> hasn't drawn its chart yet: await chart.whenReady() first.`)
  if (!Object.hasOwn(chart, "getState")) throw wait()
  if (getState === undefined || describe === undefined || send === undefined || reset === undefined) throw wait()
  if (toAnimatedSvg === undefined || getSteps === undefined || checkContrast === undefined) throw wait()
  if (follow === undefined || getRun === undefined) throw wait()
  return { getState, describe, send, reset, toAnimatedSvg, getSteps, getRun, checkContrast, follow }
}

/**
 * Settles when the chart has drawn its machine, or has an error to show in its place. `load` starts a chart that is
 * waiting to be scrolled to.
 */
const waiting = async (chart: Chart, load: boolean) => {
  // A machine set a moment ago isn't the one the chart is ready with.
  await chart.settled?.()
  return new Promise<ChartState>((resolve, reject) => {
    const failed = () => new Error(chart.chartError ?? "The chart has an error.")
    if (chart.dataset["chart"] === "ready") return resolve(drawn(chart).getState())
    if (chart.dataset["chart"] === "error") return reject(failed())
    // The attribute and not the events: a chart is also loading, and then ready, when it is given another `base`.
    const observer = new MutationObserver(() => {
      const now = chart.dataset["chart"]
      if (now !== "ready" && now !== "error") return
      observer.disconnect()
      if (now === "ready") resolve(drawn(chart).getState())
      else reject(failed())
    })
    observer.observe(chart, { attributeFilter: ["data-chart"] })
    if (load) void chart.mount?.()
  })
}

/**
 * The element's methods, callable before its chart has loaded: the asynchronous ones wait for it, so
 * `chart.follow(actor)` or `await chart.send("PAY")` in a page's first script works. The rest say to wait.
 */
const early: Drawn & { whenReady(): Promise<ChartState> } & ThisType<Chart> = {
  whenReady() {
    return waiting(this, true)
  },
  // Not loaded early: a chart that follows an actor starts when the reader reaches it.
  follow(actor) {
    let stop: (() => void) | undefined
    let stopped = false
    void waiting(this, false).then(
      () => {
        if (!stopped) stop = drawn(this).follow(actor)
      },
      () => undefined
    )
    return () => {
      stopped = true
      stop?.()
    }
  },
  async send(event) {
    await waiting(this, true)
    return drawn(this).send(event)
  },
  async reset() {
    await waiting(this, true)
    return drawn(this).reset()
  },
  async toAnimatedSvg(options) {
    await waiting(this, true)
    return drawn(this).toAnimatedSvg(options)
  },
  getState() {
    return drawn(this).getState()
  },
  describe() {
    return drawn(this).describe()
  },
  getSteps() {
    return drawn(this).getSteps()
  },
  getRun() {
    return drawn(this).getRun()
  },
  checkContrast(only) {
    return drawn(this).checkContrast(only)
  }
}
/**
 * Called by embed.js as soon as it has registered the tag, not a tick later: bundled into an app, the code that
 * imported it runs in the same breath and may call these at once.
 */
export function addMethods() {
  const defined = customElements.get(TAG)
  if (defined === undefined) void customElements.whenDefined(TAG).then(addMethods)
  else Object.assign(defined.prototype, early)
}

/**
 * Source inside the tag: `<script type="text/typescript">` is raw text, so `<` and `>` in
 * TypeScript survive, and the browser neither runs nor shows it. A `code` attribute wins.
 */
const INLINE = `${TAG}:not([code]) > script[type="text/typescript"]`
/** A Mermaid state diagram inside the tag, `<script type="text/mermaid">`, converted to machine code here. */
const INLINE_MERMAID = `${TAG}:not([code]) > script[type="text/mermaid"]`

/**
 * A MachineJSON definition inside the tag, `<script type="application/json">`, or shared by several charts on the
 * page: `definition="#checkout"` names the element (usually such a script) that holds it.
 */
const INLINE_DEFINITION = `${TAG}:not([definition]) > script[type="application/json"]`
const SHARED_DEFINITION = `${TAG}[definition^="#"]`
/** `base="#checkout-before"`: the version a chart diffs against, shared the same way. */
const SHARED_BASE = `${TAG}[base^="#"]`

/** What Markdown renderers emit for a ```statechart fence: markdown-it, marked, Shiki, Expressive Code. */
const FENCES = ["pre > code.language-statechart", "pre.language-statechart", "pre[data-language='statechart']"].join(
  ","
)

/**
 * Fences run their code, so a page opts in with `<meta name="auto-visualizer-fences" content="on">`.
 * Sites where visitors write Markdown leave it off, and visitors' fences stay code.
 */
// Read once, from <head> only: markup added later, or in the body, can't turn fences on.
const fencesOn = document.head.querySelector('meta[name="auto-visualizer-fences"][content="on"]') !== null

function upgrade() {
  for (const script of document.querySelectorAll(INLINE)) {
    script.parentElement?.setAttribute("code", script.textContent ?? "")
  }
  const diagrams = document.querySelectorAll(INLINE_MERMAID)
  // Its own chunk, so pages without a diagram don't download the converter.
  if (diagrams.length > 0)
    void import("../mermaid/mermaid").then(({ machineFromMermaid }) => {
      for (const script of diagrams) {
        // Rechecked after the import: the page may have moved the script or given the chart code meanwhile.
        const chart = script.parentElement
        if (chart?.localName !== TAG || chart.hasAttribute("code")) continue
        // A diagram that doesn't parse becomes code that throws, so the chart shows the reason.
        let code: string
        try {
          code = machineFromMermaid(script.textContent ?? "")
        } catch (error) {
          code = `throw new Error(${JSON.stringify(errorMessage(error))})`
        }
        chart.setAttribute("code", code)
      }
    })
  for (const script of document.querySelectorAll(INLINE_DEFINITION)) {
    script.parentElement?.setAttribute("definition", script.textContent ?? "")
  }
  for (const [selector, attribute] of [
    [SHARED_DEFINITION, "definition"],
    [SHARED_BASE, "base"]
  ] as const) {
    for (const chart of document.querySelectorAll(selector)) {
      const ref = chart.getAttribute(attribute) ?? ""
      const source = document.getElementById(ref.slice(1))
      // Left as it is when missing: the chart reports the attribute isn't JSON, naming what it was given.
      if (source !== null) chart.setAttribute(attribute, source.textContent ?? "")
    }
  }
  if (!fencesOn) return
  for (const match of document.querySelectorAll(FENCES)) {
    const pre = match.closest("pre")
    if (pre === null) continue
    const chart = document.createElement(TAG)
    chart.setAttribute("code", pre.textContent ?? "")
    pre.replaceWith(chart)
  }
}

upgrade()
// Single-page apps render pages after load: upgrade whatever they add, once per batch.
let queued = false
new MutationObserver(() => {
  if (queued) return
  queued = true
  queueMicrotask(() => {
    queued = false
    upgrade()
  })
}).observe(document.documentElement, { childList: true, subtree: true })
