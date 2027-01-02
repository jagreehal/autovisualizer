/**
 * <auto-visualizer>: the interactive canvas on its own, for docs sites and other
 * pages that want a statechart. Built by vite.embed.config.ts.
 */
import "@/styles.css"

import { Effect, ManagedRuntime } from "effect"
import { useCallback, useEffect, useMemo, useRef, useState } from "react"

import { Canvas } from "@/canvas/Canvas"
import { DetailTable, hasDetails, scrolls } from "@/canvas/Details"
import { fontsOn, parseSize } from "@/canvas/geometry"
import { layout } from "@/canvas/layout"
import { diffGraphs } from "@/canvas/diff"
import { byState, countsByEdge, takenEdges } from "@/canvas/overlay"
import { presetCss, resolved, themeOn } from "@/canvas/palette"
import { sourceLinks } from "@/canvas/source"
import { toSvg } from "@/canvas/svg"
import { TooltipProvider } from "@/components/ui/tooltip"
import { cn } from "@/lib/utils"
import { MachineWorker } from "@/machine/client"
import { carriesCode } from "@/machine/json"

import { narrateStep, narrationStep } from "./narration"
import { contrastOf } from "./contrast"
import { describeChart } from "./describe"
import { offerTools, reportOf, stateOf } from "./web-tools"
import { MAX_HEIGHT, attach, fitTo, hostOf, pageSetsHeight } from "./host"
import { useLook, useMedia } from "./useLook"
import { eventOf, eventsFrom, linkedStep, notAccepted, parseEvent, runStep } from "./steps"
import { follow, unfollow } from "./follow"
import { LABELS } from "./labels"
import { sourceFrom } from "./load"
import { HOST } from "./shadow-styles"
import { errorMessage } from "../lib/text"
import { WalkthroughBar } from "./WalkthroughBar"
import { framesOf, viewsOf } from "./frames"
import { useStatus } from "./useStatus"
import { useSpoken } from "./useSpoken"
import { useBaseGraph } from "./useBaseGraph"

import type { Simulation } from "@/canvas/canvas-context"
import type { Size } from "@/canvas/geometry"
import type { MachineGraph } from "@/machine/graph"
import type { SimView } from "@/machine/simulate"

// Written out, not imported: the embed typings are generated from this file alone.
export type JsonValue = string | number | boolean | null | JsonValue[] | { [key: string]: JsonValue }
export type JsonObject = { [key: string]: JsonValue }
/** One of `details`: any JSON, with `undefined` for a part the page doesn't have. */
export type DetailValue =
  | JsonValue
  | { text?: string | undefined; href?: string | undefined; copy?: boolean | string | undefined }
  | { [key: string]: JsonValue | undefined }

export interface WalkthroughStep {
  /** The event to send: its type, or the whole event when it carries data, `{"type":"xstate.done.actor.pay","output":42}`. */
  event: string | { type: string; [key: string]: JsonValue }
  /** What this step shows, under the chart. */
  note?: string
}

/** One walkthrough step, as `getSteps()`, the `step` event and `narrate` see it. */
export interface NarrationStep {
  /** 1-based, as the step counter and deep links (`#checkout/2`) count. */
  index: number
  event: string
  note: string
  /** What narration says: the note, or the event when the step has none. */
  text: string
}

/** Where a chart's machine is: what `getState()`, `send()` and the `chart-ready` and `chart-change` events give. */
export interface ChartState {
  machine: string
  /** Ids of the states the machine is in, ancestors included. */
  active: ReadonlyArray<string>
  /** Events the machine takes from here. */
  accepts: ReadonlyArray<string>
  /** The data the machine carries. */
  context: JsonValue
  /** The machine reached a final state. */
  done: boolean
}

/** Why a chart has nothing to draw, as the chart itself shows it. */
export interface ChartError {
  message: string
}

/** Audio for a step: a URL, or the bytes a speech model returned. Nothing falls back to `audio-src`, then `speak`. */
export type Narrate = (step: NarrationStep) => Promise<string | Blob | undefined> | string | Blob | undefined

interface StatechartProps {
  /** Machine source, TypeScript or JavaScript. It may import xstate, effect and the xstate effect package. Wins over `definition` and `src`. */
  code?: string
  /**
   * The machine as an XState MachineJSON definition. Data, not code, so it is drawn and stepped on the page with no
   * Web Worker: it works on a page opened from disk and in sandboxed iframes. Wins over `src`. One with `@code` or
   * `@expr` runs that code, in the worker like `code`.
   */
  definition?: JsonObject
  /** URL of a machine module (.ts/.js) or a MachineJSON file (.json). */
  src?: string
  /** Id of the machine to show when the code creates several. Defaults to the first. */
  machine?: string
  /** light, dark, or auto to follow the reader's system setting. Defaults to auto. */
  theme?: "light" | "dark" | "auto"
  /**
   * A whole look by name, in both schemes: `ink` (neutral greys, ember accent), `paper` (warm, teal, tighter
   * corners), `blueprint` (navy, square, amber), `contrast` (black and white, heavier lines), `mono` (no hue),
   * `dusk` (violet neutrals, rose), `ocean` (sea blues, violet) or `rose` (rose neutrals, indigo). `shadcn` takes the
   * page's own shadcn/ui theme, and follows its `.dark` class when `theme` is auto. Leave it out for the default, pine. Any `--autoviz-*` property the page sets still wins over the preset.
   */
  preset?: "pine" | "ink" | "paper" | "blueprint" | "contrast" | "mono" | "dusk" | "ocean" | "rose" | "shadcn"
  /** The machine's input, as JSON. */
  input?: JsonObject
  /**
   * The state to open in, as its path (`payment.processing`) or full id. In parallel states, name one state per
   * region, space-separated. The machine starts as if its initial states led there: the usual initial route is
   * skipped, but entry actions, eventless transitions and done events run, so a state that passes straight
   * through opens where it lands.
   */
  state?: string
  /**
   * Context to start with, as JSON, laid over the machine's own. It's set before the machine starts, so guards see
   * it and entry actions can still change it. Works with or without `state`.
   */
  context?: JsonObject
  /**
   * A persisted snapshot to resume exactly where it left off, from `actor.getPersistedSnapshot()`: state, context,
   * history and pending timers, with no entry actions run again. Wins over `state` and `context`.
   */
  snapshot?: JsonObject
  /**
   * Follow a machine running somewhere else. Set `snapshot` as a property each time the real actor moves and the
   * chart moves with it, showing the transition taken. Clicking an event doesn't step the chart: it fires `send`
   * with the event, for the page to pass to the actor. `element.follow(actor)` does all of this for an actor on
   * the page.
   */
  live?: boolean
  /** Fires in a `live` chart when the reader clicks an event, with the event to send to the real actor. */
  onSend?: (event: JsonObject) => void
  /**
   * Offer the chart to the browser's agent (WebMCP): one tool reads where the machine is and
   * its transitions, another sends it an event. Named by the element's `id`, or else the machine's. Does nothing in
   * a browser without WebMCP.
   */
  tools?: boolean
  /**
   * Events to send before the chart shows: where the story starts. Event types, space-separated, or a JSON array
   * of types and whole events, `[{"type":"xstate.done.actor.pay","output":42}]`.
   */
  events?: string
  /** Steps to walk through, each an event and a note. Adds step controls under the chart. */
  walkthrough?: Array<WalkthroughStep>
  /** Step through the walkthrough on its own. Off for readers who ask for less motion. With narration, each step waits for its audio to end. */
  autoplay?: boolean
  /** Read each step's note aloud with the browser's voice. */
  speak?: boolean
  /** A fragment of the browser voice's name for `speak`, matched case-insensitively: `samantha`. */
  voice?: string
  /** Speaking rate for `speak`, 0.1 to 10. */
  rate?: number
  /** A recorded clip per step, `{step}` standing for its index: `audio/{step}.mp3`. A clip that can't play falls back to `speak`. */
  audioSrc?: string
  /**
   * Audio for each step from any speech model: return a URL or a Blob, or nothing to fall back to `audio-src` and
   * `speak`. Set it as a property: `element.narrate = async (step) => …`.
   */
  narrate?: Narrate
  /** Fires on each walkthrough step, played or stepped, with the step's index, event, note and spoken text. */
  onStep?: (step: NarrationStep) => void
  /**
   * The chart's own words in another language, by name: `{"next":"Étape suivante","moved":"Maintenant dans {states}."}`.
   * The names are loading, chart (`{machine}`), live, details, walkthrough, previous, next, play, pause, start, moved and stayed
   * (both `{states}`). The key, the zoom controls and the generated description are English only for now.
   */
  labels?: Record<string, string>
  /** Fires once the chart has drawn its machine, and again after a new machine loads, with where the machine is. */
  onChartReady?: (state: ChartState) => void
  /** Fires each time the machine moves: a click, a walkthrough step, `send()`, or a new snapshot on a followed one. */
  onChartChange?: (state: ChartState) => void
  /** Fires when the chart has an error to show in place of the drawing, with the message it shows. */
  onChartError?: (error: ChartError) => void
  /**
   * How often each transition was taken, by state then event: `{"payment":{"PAID":120,"DECLINED":0}}`. Each count
   * shows on its event, and a transition taken 0 times is drawn dashed. A state is its key or its full id.
   */
  // Written out, not EdgeCounts: the embed typings and attribute parsing are generated from this interface alone.
  counts?: Record<string, Record<string, number>>
  /** right, down, or auto (the default): whichever shows the chart larger in its space. */
  direction?: "auto" | "right" | "down"
  /**
   * The zoom the chart opens at: `fit` shows the whole chart, and `0.8` or `80%` sets the zoom, from 0.1 to 2.5. By
   * default a chart opens whole, or at 60% from where it starts when its labels would be too small to read whole.
   * Readers pan to the rest. With `base` it opens whole.
   */
  size?: string
  /**
   * The machine before a change, as a MachineJSON definition, or `#id` of the element holding one. The chart shows
   * the change: added states and transitions in green, removed ones in red and dashed, and anything the change left
   * unreachable flagged. It is drawn and never run, so it may carry `@code`.
   */
  base?: JsonObject
  /**
   * A colour for each state, by its key or full id: any CSS colour, `{"payment":"purple","refund":"#e8a33d"}`. The
   * state is filled with a wash of it, in light and dark themes alike.
   */
  colors?: Record<string, string>
  /**
   * Where a state's source is, as a URL with `{path}`, `{line}` and `{column}` in it:
   * `https://github.com/me/app/blob/main/{path}#L{line}`. Choosing a state then offers a link to where it is written,
   * read from its `meta.location`: `{"filePath":"src/checkout.ts","line":12,"column":3}`. Web links need a path
   * relative to the repository; an editor's (`vscode://file/{path}:{line}`) can take an absolute one.
   */
  source?: string
  /** A caption under the chart: what it shows, for every reader. Screen readers announce it with the chart. */
  caption?: string
  /**
   * What the chart can't know about the run it shows, by name: `{"trace":"4bf92f35","customer":"ada@example.com"}`. Each
   * value is any JSON, in a table under the chart. A web address becomes a link, and `{"text":"4bf92f35","href":"https://…","copy":true}`
   * gives a value its own words, a link and a copy button, each only if it is there. Set it as a property whenever something changes, as with `snapshot`. It is for the
   * reader: the chart's agent tools and exported images leave it out.
   */
  details?: Record<string, DetailValue | undefined> | null
  /**
   * The same for single states, by key or full id: `{"payment":{"took":"340ms","attempts":2}}`. A state with details
   * carries a mark, and lists them in a box beside it when a reader points at it, tabs to it or chooses it.
   */
  stateDetails?: Record<string, Record<string, DetailValue | undefined> | null> | null
}

/** One step of what `element.getRun()` gives: an event the machine took (none for the start) and where it left it. */
export interface RunStep {
  event?: JsonObject
  /** Ids of the states the machine is in, ancestors included. */
  active: ReadonlyArray<string>
  /** XState's state value: `"cart"`, `{"payment":"card"}`. */
  value: JsonValue
}

const NO_EDGES: ReadonlySet<string> = new Set()
/** What `element.toAnimatedSvg()` can be told. */
export interface AnimatedSvgOptions {
  /** The SVG's accessible name. Defaults to the caption, then the machine's id. */
  title?: string
  /** How long each step shows, in milliseconds. */
  stepMs?: number
  direction?: "right" | "down"
}

/** What `element.follow()` needs of an actor: any XState actor has it. */
export interface Followable {
  getPersistedSnapshot(): object
  subscribe(listener: () => void): { unsubscribe(): void }
  send(event: JsonObject): void
}

const STEP_MS = 1800
// Between a narrated step's end and the next: a breath, so it sounds like someone talking.
const PAUSE_MS = 400
// One empty walkthrough for every chart without one: a fresh `[]` per render would re-run the load.
const NO_STEPS: Array<WalkthroughStep> = []
const NO_COUNTS: Record<string, Record<string, number>> = {}
const NO_COLORS: Record<string, string> = {}
const NO_LABELS: Record<string, string> = {}
const NO_JSON: JsonObject = {}
export default function Statechart({
  code,
  definition,
  src,
  machine,
  theme = "auto",
  preset,
  input = NO_JSON,
  state,
  context = NO_JSON,
  snapshot,
  events,
  walkthrough = NO_STEPS,
  autoplay = false,
  counts = NO_COUNTS,
  direction = "auto",
  size,
  base,
  colors = NO_COLORS,
  source,
  caption,
  details,
  stateDetails,
  speak = false,
  voice,
  rate,
  audioSrc,
  narrate,
  onStep,
  onChartReady,
  onChartChange,
  onChartError,
  labels = NO_LABELS,
  live = false,
  onSend,
  tools = false
}: StatechartProps) {
  // A definition with no code needs no worker: its engine runs on the page. Each element has its own of either, since
  // an engine holds a single simulation; a layer builds on first use, so the one this chart doesn't use costs nothing.
  const inPage = code === undefined && definition !== undefined && !carriesCode(definition)
  // A string, so the effects below compare it by value.
  const snapshotJson = snapshot === undefined ? undefined : JSON.stringify(snapshot)
  const [runtimes] = useState(() => ({
    worker: ManagedRuntime.make(MachineWorker.layer),
    page: ManagedRuntime.make(MachineWorker.inPage)
  }))
  useEffect(
    () => () => {
      void runtimes.worker.dispose()
      void runtimes.page.dispose()
    },
    [runtimes]
  )
  const runtime = inPage ? runtimes.page : runtimes.worker

  const [graph, setGraph] = useState<MachineGraph | undefined>()
  const { baseGraph, baseError } = useBaseGraph(base)
  const [index, setIndex] = useState(0)
  const [sim, setSim] = useState<SimView | undefined>()
  const [step, setStep] = useState(0)
  const [selected, setSelected] = useState<string | undefined>()
  const [taken, setTaken] = useState<ReadonlySet<string>>(new Set())
  const [error, setError] = useState<string | undefined>()
  // Loads that have ended: one can fail in just the way the last did, which changes nothing else here.
  const [loads, setLoads] = useState(0)
  const anchor = useRef<HTMLDivElement>(null)
  // Its id names this chart in deep links: #<id>/<step>.
  const host = () => hostOf(anchor.current)
  const canvasBox = useRef<HTMLDivElement>(null)
  const [chartSize, setChartSize] = useState<Size>()
  const [painted, setPainted] = useState<{ readonly graph: MachineGraph; readonly error: string | undefined }>()
  const onShown = useCallback((of: MachineGraph, error: string | undefined) => setPainted({ graph: of, error }), [])
  const [width, setWidth] = useState(0)
  // The height of what is under the canvas: details, caption and walkthrough.
  const [below, setBelow] = useState(0)
  // A comparison opens whole: a change out of sight is one a reader misses.
  const opensAt = parseSize(size) ?? (base === undefined ? undefined : "fit")
  // replay() runs in the same tick the graph loads, before its state is visible: read the graph from here.
  const graphRef = useRef<MachineGraph | undefined>(undefined)

  const { dark, look, properties } = useLook(anchor, theme, preset)
  const reducedMotion = useMedia("(prefers-reduced-motion: reduce)")
  const [playing, setPlaying] = useState(autoplay && !reducedMotion)
  const say = useCallback(
    (name: keyof typeof LABELS, value = "") => (labels[name] ?? LABELS[name]).replace(/\{\w+\}/, value),
    [labels]
  )
  const run = useCallback(
    <A,>(program: Effect.Effect<A, unknown, MachineWorker>) =>
      runtime.runPromise(program).catch((cause: unknown) => {
        setError(errorMessage(cause))
        return undefined
      }),
    [runtime]
  )

  // One engine holds one simulation: a replay is a start and a run of sends, so two at once would interleave. Queue
  // them, and the SVG export, which replays too. `shownStep` is the step the last finished replay left showing.
  const queue = useRef<Promise<void>>(Promise.resolve())
  const serially = useCallback(<A,>(task: () => Promise<A>) => {
    const done = queue.current.then(task)
    queue.current = done.then(
      () => undefined,
      () => undefined
    )
    return done
  }, [])
  const shownStep = useRef(0)
  // The last event moved the chart forward (a click or a next step): its transition is shown travelling.
  const [forward, setForward] = useState(false)
  // The transitions a followed machine took between one snapshot and the next.
  const [moved, setMoved] = useState<ReadonlySet<string>>(NO_EDGES)
  const shown = useRef<ReadonlySet<string>>(NO_EDGES)
  // Events sent by clicking the chart since that replay: an export puts them back after it.
  const clicked = useRef<ReadonlyArray<string>>([])
  // Every event the machine took since it started, and where each left it: `element.getRun()`.
  const ran = useRef<ReadonlyArray<RunStep>>([])
  // The states the chart opens in, before any walkthrough step or click: where every path starts.
  const [opened, setOpened] = useState<ReadonlySet<string>>(NO_EDGES)

  const startOn = useCallback(
    (worker: MachineWorker["Service"], at: number) =>
      worker.start(at, JSON.stringify(input), state, JSON.stringify(context), snapshotJson),
    [input, state, context, snapshotJson]
  )
  /**
   * Start machine `at` and send `events`, then the first `count` walkthrough steps. Transitions
   * are pure, so replaying from the start is instant, and going back a step is a shorter replay.
   * An event the machine doesn't accept shows an error.
   * Unqueued: only for a task already holding the queue. Everything else calls replay.
   */
  const replayNow = useCallback(
    async (at: number, count: number, extra: ReadonlyArray<string> = []) => {
      const opening = await run(eventsFrom(events ?? ""))
      if (opening === undefined) return
      const sends = [...opening, ...walkthrough.slice(0, count).map(eventOf)]
      let view = (await run(MachineWorker.use((worker) => startOn(worker, at))))?.view
      const path = new Set<string>()
      const steps = view === undefined ? [] : [runStep(view)]
      for (const event of sends) {
        if (view === undefined) return
        const before = view
        view = (await run(MachineWorker.use((worker) => worker.send(JSON.stringify(event)))))?.view
        if (view !== undefined && !view.handled) {
          setError(notAccepted(event.type, before))
          return
        }
        if (view !== undefined && graphRef.current !== undefined)
          for (const id of takenEdges(graphRef.current, view.taken)) path.add(id)
        if (view !== undefined) steps.push(runStep(view, JSON.stringify(event)))
      }
      // Clicked events were accepted when clicked, and transitions are pure, so they are again.
      for (const eventJson of extra) {
        if (view === undefined) return
        view = (await run(MachineWorker.use((worker) => worker.send(eventJson))))?.view
        if (view !== undefined) steps.push(runStep(view, eventJson))
      }
      setForward(count > shownStep.current)
      setMoved(NO_EDGES)
      setSim(view)
      setTaken(path)
      setStep(count)
      shownStep.current = count
      clicked.current = extra
      ran.current = steps
      setOpened(new Set(steps[opening.length]?.active))
      return view
    },
    [run, startOn, events, walkthrough]
  )
  const replay = useCallback(
    (at: number, count: number, extra: ReadonlyArray<string> = []) => serially(() => replayNow(at, count, extra)),
    [serially, replayNow]
  )

  /**
   * The space `direction="auto"` compares layouts in: the canvas's width, and its height when the page sets one. When
   * it doesn't, the element grows to fit the chart (up to MAX_HEIGHT), so that is the height to fit in.
   */
  const fitArea = useCallback(() => {
    const box = canvasBox.current
    const element = host()
    if (box === null) return { width: 0, height: 0 }
    return {
      width: box.clientWidth,
      height: element !== null && pageSetsHeight(element) ? box.clientHeight : MAX_HEIGHT
    }
  }, [])

  const go = (count: number) => {
    const id = host()?.id
    if (id) history.replaceState(null, "", `#${id}/${count}`)
    return replay(index, count)
  }

  // The load below reads the newest replay without loading again when only what it replays has changed.
  const latestReplay = useRef(replay)
  latestReplay.current = replay
  useEffect(() => {
    let cancelled = false
    setError(undefined)
    // Until this machine is loaded there is nothing for a new snapshot to be shown on.
    graphRef.current = undefined
    const element = host()
    if (element !== null) element.dataset["chart"] = "loading"
    void sourceFrom(code, definition, inPage, src)
      // A replaced load must not reach the worker: it would swap the machine under the new diagram.
      .then((source) => (cancelled ? undefined : run(MachineWorker.use((worker) => worker.load(source)))))
      .then(async (loaded) => {
        if (cancelled || loaded === undefined) return
        const found = machine === undefined ? 0 : loaded.machines.findIndex((graph) => graph.id === machine)
        if (found < 0) {
          const ids = loaded.machines.map((graph) => graph.id).join(", ")
          return setError(`No machine "${machine}" here. The code creates: ${ids}`)
        }
        graphRef.current = loaded.machines[found]
        // Where the last machine was says nothing about this one: the chart is ready again once it has been started.
        setSim(undefined)
        setGraph(loaded.machines[found])
        setIndex(found)
        setSelected(undefined)
        // A deep link (#<id>/<step>) opens the walkthrough at that step.
        const view = await latestReplay.current(found, linkedStep(host()?.id, walkthrough.length) ?? 0)
        shown.current = new Set(view?.active)
      })
      .catch((cause: unknown) => !cancelled && setError(errorMessage(cause)))
      .finally(() => !cancelled && setLoads((count) => count + 1))
    return () => {
      cancelled = true
    }
  }, [code, definition, inPage, src, machine, run, walkthrough.length])

  // A new snapshot, state, context or input on a chart already drawn: the same machine, shown somewhere else. The
  // machine isn't loaded or laid out again, so a page can set `snapshot` as often as its actor moves.
  useEffect(() => {
    const drawn = graphRef.current
    if (drawn === undefined) return
    let cancelled = false
    setError(undefined)
    void replay(index, shownStep.current).then((view) => {
      if (cancelled || view === undefined) return
      const before = shown.current
      const now = new Set(view.active)
      shown.current = now
      // What a snapshot can't say is which transition led to it: show those that lead from where the machine was
      // to where it newly is.
      const led = drawn.edges.filter(
        (edge) => before.has(edge.source) && now.has(edge.target) && !before.has(edge.target)
      )
      setMoved(new Set(led.map((edge) => edge.id)))
    })
    return () => {
      cancelled = true
    }
  }, [replay, index])

  const latest = useRef({ sim, live })
  latest.current = { sim, live }
  /** One event, from a click, `element.send()` or the browser's agent: where the machine went, and whether it moved. */
  const sendEvent = useCallback(
    (event: { type: string }) =>
      serially(async () => {
        const eventJson = JSON.stringify(event)
        // A followed machine is the page's to step: the event goes there, and the next snapshot shows where it went.
        // Whether it was taken isn't known here, so say whether the machine was accepting it.
        if (latest.current.live) {
          const before = latest.current.sim
          hooks.current.onSend?.(parseEvent(eventJson))
          return { view: before, handled: before?.nextEvents.some((next) => next.label === event.type) ?? false }
        }
        const result = await run(MachineWorker.use((worker) => worker.send(eventJson)))
        if (result === undefined) throw new Error(`The chart couldn't take ${event.type}.`)
        setForward(true)
        setMoved(NO_EDGES)
        setSim(result.view)
        shown.current = new Set(result.view.active)
        if (result.view.handled) {
          clicked.current = [...clicked.current, eventJson]
          ran.current = [...ran.current, runStep(result.view, eventJson)]
        }
        return { view: result.view, handled: result.view.handled }
      }),
    [run, serially]
  )

  // WebMCP: the browser's agent reads the chart and steps it, as a reader would.
  useEffect(() => {
    if (!tools || graph === undefined) return
    return offerTools({
      name: host()?.id || graph.id,
      describe: () => reportOf(graph, latest.current.sim),
      send: async (event) => {
        const sent = await sendEvent(event)
        return { ...reportOf(graph, sent.view), handled: sent.handled }
      }
    })
  }, [tools, graph, sendEvent])

  // `element.follow(actor)`: the chart shows where a running actor is, and events clicked on it go to the actor.
  useEffect(() => {
    const element = host()
    if (element === null) return
    const detach = attach(element, { follow: (actor: Followable) => follow(element, actor) })
    return () => {
      detach?.()
      // Nothing is drawn now: if the element was moved, `whenReady()` waits for the next drawing.
      delete element.dataset["chart"]
      // Not when it was only moved: by then it is back in the page.
      queueMicrotask(() => {
        if (!element.isConnected) unfollow(element)
      })
    }
  }, [])

  const diffed = useMemo(
    () => (graph === undefined || baseGraph === undefined ? undefined : diffGraphs(baseGraph, graph)),
    [graph, baseGraph]
  )

  /**
   * `element.toAnimatedSvg()`: the walkthrough as one self-contained SVG that steps through itself with CSS, for
   * places that can't run the element, such as a README. A docs build calls it from a headless browser. Each frame's
   * caption is the step's event and note. Afterwards the chart shows the step it showed before.
   */
  useEffect(() => {
    const element = host()
    if (element === null || graph === undefined) return
    const toAnimatedSvg = async (options: AnimatedSvgOptions = {}) => {
      const opening = await Effect.runPromise(eventsFrom(events ?? ""))
      // Queued behind any replay in flight (the first one starts as the chart loads). The restore runs in the same
      // turn, so a click queued meanwhile meets the state the chart shows, not the export's last frame.
      const views = await serially(() =>
        runtime
          .runPromise(MachineWorker.use((worker) => viewsOf(worker, startOn(worker, index), opening, walkthrough)))
          .finally(() => replayNow(index, shownStep.current, clicked.current))
      )
      // With the root's header row: toSvg draws the machine's name bar there.
      const laid = await layout(
        diffed?.graph ?? graph,
        options.direction === "down" ? "DOWN" : "RIGHT",
        true,
        undefined,
        diffed?.changes,
        fontsOn(anchor.current)
      )
      return toSvg(laid, framesOf(views, walkthrough), {
        title: options.title ?? `${graph.id} statechart`,
        stepMs: options.stepMs,
        changes: diffed?.changes,
        colors: resolved(byState(graph, colors), anchor.current),
        theme: themeOn(element, dark ? "dark" : "light", look, anchor.current)
      })
    }
    return attach(element, { toAnimatedSvg })
  }, [graph, index, runtime, serially, events, startOn, walkthrough, replayNow, dark, look, diffed, colors])

  // A deep link followed on the page already showing the chart moves it too. go() writes the hash with
  // replaceState, which fires no hashchange, so stepping doesn't loop back here.
  useEffect(() => {
    if (graph === undefined) return
    const follow = () => {
      const linked = linkedStep(host()?.id, walkthrough.length)
      if (linked === undefined) return
      setPlaying(false)
      void replay(index, linked)
    }
    addEventListener("hashchange", follow)
    return () => removeEventListener("hashchange", follow)
  }, [graph, index, replay, walkthrough.length])

  // Narration: each step announced, then voiced. Hooks sit in refs, so a new function from the page doesn't re-narrate.
  const hooks = useRef({ narrate, onStep, onSend })
  hooks.current = { narrate, onStep, onSend }
  const narrates = speak || audioSrc !== undefined || narrate !== undefined
  // The step whose narration finished: autoplay moves on from it.
  const [narrated, setNarrated] = useState(0)
  useEffect(() => {
    const walk = walkthrough[step - 1]
    if (graph === undefined || walk === undefined) return
    const detail = narrationStep(step, eventOf(walk).type, walk.note)
    hooks.current.onStep?.(detail)
    if (!narrates) return
    setNarrated(0)
    const controller = new AbortController()
    void narrateStep(detail, { narrate: hooks.current.narrate, audioSrc, speak, voice, rate }, controller.signal).then(
      () => !controller.signal.aborted && setNarrated(step)
    )
    return () => controller.abort()
  }, [step, graph, walkthrough, narrates, audioSrc, speak, voice, rate])

  // `element.getSteps()`: every step's text, to record clips with any speech model ahead of time.
  useEffect(() => {
    const getSteps = () => walkthrough.map((walk, i) => narrationStep(i + 1, eventOf(walk).type, walk.note))
    return attach(host(), { getSteps })
  }, [walkthrough])

  const failure = error ?? baseError

  // `element.getState()`, `send()`, `reset()` and `describe()`: the chart driven and read from the page's script.
  useEffect(() => {
    if (graph === undefined) return
    return attach(host(), {
      getState: () => stateOf(graph, latest.current.sim),
      describe: () => describeChart(graph, latest.current.sim?.active),
      getRun: () => ran.current,
      send: async (event: string | { type: string }) => {
        const sent = await sendEvent(event instanceof Object ? event : { type: event })
        return { ...stateOf(graph, sent.view), handled: sent.handled }
      },
      reset: async () => stateOf(graph, await replay(index, 0))
    })
  }, [graph, index, replay, sendEvent])

  // `element.checkContrast()`: what the chart draws now that falls short of WCAG, for a page to test its theme with.
  useEffect(() => {
    const element = host()
    if (element === null) return
    return attach(element, {
      checkContrast: (only: "all" | "failing" = "failing") => contrastOf(element, only)
    })
  }, [])

  // Autoplay: one step at a time, stopping at the end. A narrated step waits for its audio, then a breath.
  useEffect(() => {
    if (!playing || graph === undefined) return
    if (step >= walkthrough.length) return setPlaying(false)
    const voiced = narrates && step > 0
    if (voiced && narrated !== step) return
    const timer = setTimeout(() => void replay(index, step + 1), voiced ? PAUSE_MS : STEP_MS)
    return () => clearTimeout(timer)
  }, [playing, step, graph, index, replay, walkthrough.length, narrates, narrated])

  const spoken = useSpoken(graph, sim, say, walkthrough.length === 0)

  const drawnGraph = diffed?.graph ?? graph
  useStatus(
    anchor,
    {
      graph,
      sim,
      failure: failure ?? (painted?.graph === drawnGraph ? painted?.error : undefined),
      // With the earlier version it is compared with, so an export made at once has the changes in it.
      shown: (base === undefined || baseGraph !== undefined) && painted?.graph === drawnGraph
    },
    { onChartReady, onChartChange, onChartError },
    graphRef,
    loads
  )

  const simulation = useMemo<Simulation>(
    () => ({
      active: new Set(sim?.active ?? []),
      enabled: new Set(sim?.nextEvents.map((event) => event.eventJson) ?? []),
      // Queued like replays, so a click never lands inside an export's run of events.
      send: (eventJson) => void sendEvent(JSON.parse(eventJson)).catch(() => undefined),
      fired:
        moved.size > 0
          ? moved
          : new Set(forward && graph !== undefined && sim !== undefined ? takenEdges(graph, sim.taken) : [])
    }),
    [sim, sendEvent, forward, graph, moved]
  )

  const hasCanvas = graph !== undefined && failure === undefined
  useEffect(() => {
    const element = anchor.current
    if (element === null) return
    const observer = new ResizeObserver(() => {
      setWidth(element.clientWidth)
      setBelow(element.clientHeight - (canvasBox.current?.clientHeight ?? element.clientHeight))
    })
    observer.observe(element)
    if (canvasBox.current !== null) observer.observe(canvasBox.current)
    return () => observer.disconnect()
  }, [hasCanvas])

  // Size the element to the chart, unless the page sets a height (page.ts reads --autoviz-fit).
  useEffect(() => {
    const element = host()
    if (element === null || chartSize === undefined || width === 0) return
    // At the start of a frame, before the browser reports sizes: React may commit while it does, and a box resized
    // then is an error on the page.
    const frame = requestAnimationFrame(() => fitTo(element, chartSize, width, opensAt, below))
    return () => cancelAnimationFrame(frame)
  }, [chartSize, width, opensAt, below])

  // Read when the chart or its scheme changes, not on every render.
  // oxlint-disable-next-line react-hooks/exhaustive-deps
  const fonts = useMemo(() => fontsOn(anchor.current), [graph, dark, preset])
  const stateColors = useMemo(() => (graph === undefined ? undefined : byState(graph, colors)), [graph, colors])

  const aboutStates = useMemo(
    () =>
      graph === undefined
        ? undefined
        : new Map(
            [...byState(graph, stateDetails ?? {})].flatMap(([id, about]) =>
              hasDetails(about) ? [[id, about] as const] : []
            )
          ),
    [graph, stateDetails]
  )

  const edgeCounts = useMemo(() => (graph === undefined ? undefined : countsByEdge(graph, counts)), [graph, counts])
  const sources = useMemo(
    () => (graph === undefined || source === undefined ? undefined : sourceLinks(graph, source, document.baseURI)),
    [graph, source]
  )

  return (
    <div
      ref={anchor}
      data-preset={look}
      role="figure"
      aria-label={caption ?? (graph === undefined ? say("loading") : say("chart", graph.id))}
      aria-describedby={graph === undefined ? undefined : "description"}
      className="flex h-full flex-col bg-sc-canvas font-sans text-foreground antialiased"
    >
      <style>{HOST + properties + presetCss(look)}</style>
      {/* The chart in words, for a reader who can't see the drawing; and each move, said as it happens. */}
      {graph !== undefined && (
        <p id="description" className="sr-only whitespace-pre-line">
          {describeChart(graph)}
        </p>
      )}
      <p aria-live="polite" className="sr-only">
        {spoken}
      </p>
      {failure !== undefined ? (
        <p part="error" role="alert" className="p-4 font-mono text-sm text-destructive">
          {failure}
        </p>
      ) : graph === undefined ? (
        <p part="loading" className="m-auto text-sm text-muted-foreground">
          {say("loading")}
        </p>
      ) : (
        <TooltipProvider delayDuration={300}>
          <div ref={canvasBox} className="relative min-h-0 flex-1">
            {live && (
              <p
                role="status"
                className="pointer-events-none absolute top-3 left-3 z-10 flex items-center gap-1.5 rounded-full border bg-background px-2.5 py-1 text-xs font-semibold"
              >
                <span className="size-2 rounded-full bg-sc-active" />
                {say("live")}
              </p>
            )}
            <Canvas
              graph={drawnGraph ?? graph}
              changes={diffed?.changes}
              colors={stateColors}
              details={aboutStates}
              simulation={simulation}
              sources={sources}
              opened={opened}
              selected={selected}
              onSelect={setSelected}
              onReset={live ? undefined : () => go(0).then(() => undefined)}
              onBack={
                clicked.current.length === 0
                  ? undefined
                  : () => void replay(index, shownStep.current, clicked.current.slice(0, -1))
              }
              initialDirection={direction === "down" ? "DOWN" : direction === "right" ? "RIGHT" : "AUTO"}
              fitArea={fitArea}
              size={opensAt}
              fonts={fonts}
              counts={edgeCounts}
              taken={taken}
              onLayout={setChartSize}
              onShown={onShown}
            />
          </div>
          {hasDetails(details) && (
            <div
              part="details"
              role="group"
              aria-label={say("details")}
              // It scrolls when there is more than fits, and a keyboard scrolls what it can reach.
              tabIndex={0}
              className={cn(
                scrolls,
                "max-h-[min(8rem,40%)] shrink-0 border-t border-[var(--autoviz-border,var(--sc-edge))] px-4 py-2.5"
              )}
            >
              <DetailTable details={details} />
            </div>
          )}
          {caption !== undefined && (
            <p
              part="caption"
              className="shrink-0 border-t border-[var(--autoviz-border,var(--sc-edge))] bg-background px-4 py-2.5 font-mono text-xs text-muted-foreground"
            >
              {caption}
            </p>
          )}
          {walkthrough.length > 0 && (
            <WalkthroughBar
              steps={walkthrough}
              step={step}
              playing={playing}
              say={say}
              onStep={(to) => {
                setPlaying(false)
                void go(to)
              }}
              onPlay={() => {
                // From the end, it plays again from the start.
                if (!playing && step >= walkthrough.length) void go(0)
                setPlaying(!playing)
              }}
            />
          )}
        </TooltipProvider>
      )}
    </div>
  )
}
