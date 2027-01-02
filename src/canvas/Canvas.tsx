import { Background, BackgroundVariant, Panel, ReactFlow } from "@xyflow/react"
import { ArrowDownIcon, ArrowRightIcon, CodeXmlIcon, MousePointer2Icon, RotateCcwIcon, Undo2Icon } from "lucide-react"
import { useEffect, useMemo, useRef, useState } from "react"

import { cn } from "@/lib/utils"

import { EmbedView } from "./EmbedView"
import { Key } from "./Key"
import { Paths } from "./Paths"
import { EMBED_INSET, MAX_FIT, ZOOM, roomier } from "./geometry"
import { layout } from "./layout"
import { routeTo } from "./route"
import { errorMessage } from "@/lib/text"
import { StateNodeView } from "./StateNode"
import { CanvasContext } from "./canvas-context"
import { firstLeaf, neighbour, stateUnder } from "./keyboard"
import { Control, FullscreenToggle, ZoomControls, chrome, divider, iconButton } from "./controls"
import { ArrowMarkers, TransitionEdgeView } from "./TransitionEdge"

import type { Change } from "./diff"
import { BOX } from "./Details"
import type { DetailValues } from "./Details"
import type { SourceLink } from "./source"

import type { ChartSize, Fonts, Size } from "./geometry"
import type { Direction, Laidout } from "./layout"
import type { MachineGraph } from "@/machine/graph"
import type { Simulation, Tool } from "./canvas-context"

const nodeTypes = { state: StateNodeView }
const edgeTypes = { transition: TransitionEdgeView }

export interface CanvasProps {
  readonly graph: MachineGraph
  readonly simulation: Simulation
  readonly selected: string | undefined
  readonly onSelect: (stateId: string | undefined) => void
  /** Where each state is written, by state id: choosing one offers the link. */
  readonly sources?: ReadonlyMap<string, SourceLink> | undefined
  /** The states the chart opens in, where paths start. */
  readonly opened: ReadonlySet<string>
  /** Starts the machine over. Left out for a machine the page runs, which isn't the reader's to rewind. */
  readonly onReset?: (() => Promise<void>) | undefined
  /** Takes back the last event; undefined when there is none. */
  readonly onBack?: (() => void) | undefined
  /** AUTO lays the chart out both ways and keeps the one that shows it larger in `fitArea`. */
  readonly initialDirection?: Direction | "AUTO"
  /** The space the chart will be fitted to, for AUTO: the canvas, or as tall as it may grow. */
  readonly fitArea?: () => Size
  /** How often each edge was taken, by edge id: shown on its pill, and an edge never taken is drawn dashed. */
  readonly counts?: ReadonlyMap<string, number>
  /** Edges a replay took, highlighted as a path. */
  readonly taken?: ReadonlySet<string>
  /** A diff's added and removed states and edges, by id (see diff.ts). */
  readonly changes?: ReadonlyMap<string, Change>
  /** A CSS colour for each state the page coloured, by state id. */
  readonly colors?: ReadonlyMap<string, string>
  /** What the page tells readers about a state, by state id: listed in a box beside it. */
  readonly details?: ReadonlyMap<string, DetailValues>
  /** The fonts the chart is drawn in, when a theme changes them: labels are measured with these. */
  readonly fonts?: Fonts
  /** How large the chart opens. */
  readonly size?: ChartSize
  /** The laid-out chart's size, each time it is laid out. */
  readonly onLayout?: (size: { readonly width: number; readonly height: number }) => void
  /** Once `graph` is on the page, lines and all, or can't be laid out and why. */
  readonly onShown?: (graph: MachineGraph, error: string | undefined) => void
}

/** Runs `then` once what React has just rendered is painted. React Flow draws the lines a frame after the states. */
function afterPaint(then: () => void) {
  let frame = requestAnimationFrame(() => (frame = requestAnimationFrame(finish)))
  // A hidden tab has no frames.
  const timer = setTimeout(finish, 250)
  function stop() {
    cancelAnimationFrame(frame)
    clearTimeout(timer)
  }
  function finish() {
    stop()
    then()
  }
  return stop
}

/** A walk gives up after this many events: a guard can keep sending it back. */
const WALK_LIMIT = 24
const WALK_STEP_MS = 550

const NO_COUNTS: ReadonlyMap<string, number> = new Map()
const NOT_TAKEN: ReadonlySet<string> = new Set()
const NO_CHANGES: ReadonlyMap<string, Change> = new Map()
const NO_COLORS: ReadonlyMap<string, string> = new Map()
const NO_DETAILS: ReadonlyMap<string, DetailValues> = new Map()
const NO_SOURCES: ReadonlyMap<string, SourceLink> = new Map()

export function Canvas({
  graph: drawn,
  simulation,
  selected,
  onSelect,
  sources = NO_SOURCES,
  opened,
  onReset,
  onBack,
  initialDirection = "AUTO",
  counts = NO_COUNTS,
  taken = NOT_TAKEN,
  changes = NO_CHANGES,
  colors = NO_COLORS,
  details = NO_DETAILS,
  onLayout,
  onShown,
  fitArea,
  size,
  fonts
}: CanvasProps) {
  // What can be walked: a diff draws removed transitions too, and the machine has them no more.
  const graph = useMemo(
    () => ({ ...drawn, edges: drawn.edges.filter((edge) => changes.get(edge.id) !== "removed") }),
    [drawn, changes]
  )
  // Undefined until AUTO has picked one.
  const [direction, setDirection] = useState<Direction | undefined>(
    initialDirection === "AUTO" ? undefined : initialDirection
  )
  const [tool, setTool] = useState<Tool>("simulate")
  const [hovered, setHovered] = useState<string | undefined>()
  // The state whose details are open. A pointer passing over opens none, and has time to cross into the box.
  const [read, setRead] = useState<string | undefined>()
  // The state a reader chose: its details stay open until they are dismissed.
  const [pinned, setPinned] = useState<string | undefined>()
  const readTimer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const readSoon = (id: string | undefined, wait: number) => {
    clearTimeout(readTimer.current)
    readTimer.current = setTimeout(() => setRead(id), wait)
  }
  useEffect(() => () => clearTimeout(readTimer.current), [])
  // A box the page took away doesn't come back by itself.
  if (pinned !== undefined && !details.has(pinned)) setPinned(undefined)
  const reading = read !== undefined && details.has(read) ? read : pinned
  const closeDetails = () => {
    readSoon(undefined, 0)
    setRead(undefined)
    setPinned(undefined)
  }
  // The state the simulation is walking to, an event at a time, and how many it has sent on the way.
  const [destination, setDestination] = useState<string | undefined>()
  const walked = useRef(0)
  const [focused, setFocused] = useState<string | undefined>()
  const [laidout, setLaidout] = useState<Laidout | undefined>()
  const [shown, setShown] = useState<MachineGraph | undefined>()
  // Shown in place of the chart when a layout throws.
  const [layoutError, setLayoutError] = useState<string | undefined>()
  const failed = (cause: unknown) => setLayoutError(`The chart couldn't be laid out: ${errorMessage(cause)}`)

  // AUTO: lay out both ways and pick, then lay out the pick as usual (layouts of a docs-sized machine take
  // milliseconds; keeping one effect path is worth the third).
  useEffect(() => {
    if (direction !== undefined) return
    let cancelled = false
    const sizeOf = (laid: Laidout): Size => ({ width: laid.nodes[0]?.width ?? 1, height: laid.nodes[0]?.height ?? 1 })
    void Promise.all([
      layout(drawn, "RIGHT", false, counts, changes, fonts),
      layout(drawn, "DOWN", false, counts, changes, fonts)
    ]).then(
      ([right, down]) => {
        if (cancelled) return
        const area = fitArea?.()
        setDirection(
          area === undefined || area.width === 0
            ? "RIGHT"
            : roomier(sizeOf(right), sizeOf(down), area, EMBED_INSET, MAX_FIT)
        )
      },
      (cause: unknown) => !cancelled && failed(cause)
    )
    return () => {
      cancelled = true
    }
  }, [drawn, direction, counts, changes, fitArea, fonts])

  useEffect(() => {
    if (direction === undefined) return
    let cancelled = false
    void layout(drawn, direction, false, counts, changes, fonts).then(
      (result) => {
        if (cancelled) return
        setLayoutError(undefined)
        setLaidout(result)
        setShown(drawn)
        const root = result.nodes[0]
        if (root) onLayout?.({ width: root.width ?? 0, height: root.height ?? 0 })
      },
      (cause: unknown) => !cancelled && failed(cause)
    )
    return () => {
      cancelled = true
    }
  }, [drawn, direction, counts, changes, onLayout, fonts])

  useEffect(() => {
    if (layoutError !== undefined) return onShown?.(drawn, layoutError)
    return shown === drawn ? afterPaint(() => onShown?.(drawn, undefined)) : undefined
  }, [shown, drawn, layoutError, onShown])

  useEffect(() => {
    if (destination === undefined) return
    const next = simulation.active.has(destination)
      ? undefined
      : routeTo(graph, simulation.active, destination)?.find((edge) => edge.eventJson !== undefined)?.eventJson
    // Arrived, no way on, or a guard keeps turning the walk back: stop.
    if (next === undefined || !simulation.enabled.has(next) || walked.current >= WALK_LIMIT) {
      walked.current = 0
      setDestination(undefined)
      return
    }
    // The first event goes at once; each later one waits for the dot before it to arrive.
    const timer = setTimeout(() => simulation.send(next), walked.current === 0 ? 0 : WALK_STEP_MS)
    walked.current += 1
    return () => clearTimeout(timer)
  }, [destination, simulation, graph])

  /** A click or Enter on a state: simulating, walk the machine there if it can get there; otherwise inspect it. */
  const choose = (id: string) => {
    // Asked here, not read from the hover: a tap has none.
    const canGo =
      tool === "simulate" &&
      simulation.active.size > 0 &&
      !simulation.active.has(id) &&
      routeTo(graph, simulation.active, id) !== undefined
    if (canGo) setDestination(id)
    // A state with a link to its source is chosen as the machine goes there, so the link shows.
    if (!canGo || sources.has(id)) onSelect(id)
    setPinned(details.has(id) ? id : undefined)
  }

  if (layoutError !== undefined)
    return (
      <p role="alert" className="h-full bg-sc-canvas p-4 font-mono text-sm text-destructive">
        {layoutError}
      </p>
    )
  if (laidout === undefined) return <div className="h-full bg-sc-canvas" />
  const [root] = laidout.nodes
  const link = selected === undefined ? undefined : sources.get(selected)
  const going = destination === undefined ? undefined : routeTo(graph, simulation.active, destination)
  const preview =
    tool === "simulate" && hovered !== undefined && !simulation.active.has(hovered) && simulation.active.size > 0
      ? routeTo(graph, simulation.active, hovered)
      : undefined
  const route = new Set((going ?? preview ?? []).map((edge) => edge.id))
  const key = (
    <Key
      graph={drawn}
      laidout={laidout}
      simulating={simulation.active.size > 0}
      counts={counts}
      changes={changes}
      details={details}
      className={iconButton}
    />
  )
  return (
    <CanvasContext
      value={{
        ...simulation,
        tool,
        selected,
        counts,
        taken,
        changes,
        colors,
        details,
        reading: {
          id: reading,
          side: direction === "DOWN" ? "right" : "bottom",
          hold: (id) => readSoon(id, 0),
          close: closeDetails
        },
        route,
        canGoTo: preview === undefined ? undefined : hovered,
        focus: tool === "select" ? hovered : undefined,
        // Tab lands where the reader last was, or else where the machine is, or where it starts.
        cursor: laidout.nodes.some((node) => node.data.state.id === focused)
          ? focused
          : firstLeaf(laidout, simulation.active)
      }}
    >
      <ArrowMarkers />
      <ReactFlow
        key={`${graph.id}:${direction}`}
        nodes={[...laidout.nodes]}
        edges={[...laidout.edges]}
        nodeTypes={nodeTypes}
        edgeTypes={edgeTypes}
        minZoom={ZOOM.min}
        maxZoom={ZOOM.max}
        nodesConnectable={false}
        nodesDraggable={false}
        elementsSelectable={false}
        panOnDrag
        // A mouse that slips a little while it clicks an event still clicks it.
        paneClickDistance={4}
        // In a docs page the wheel and a vertical swipe scroll the page (styles.css hands vertical swipes to the
        // browser). EmbedView pans by one finger sideways; two fingers pan and pinch the chart.
        preventScrolling={false}
        zoomOnScroll={false}
        zoomOnPinch
        zoomOnDoubleClick={false}
        nodesFocusable={false}
        edgesFocusable={false}
        onNodeClick={(_, node) => choose(node.data.state.id)}
        onFocus={(event) => {
          const id = stateUnder(event.target)
          setFocused(id)
          // The way there shows for a state reached by keyboard, as it does under the pointer.
          if (id !== undefined && event.target.matches(":focus-visible")) {
            setHovered(id)
            readSoon(id, 0)
          }
        }}
        onBlur={() => {
          setHovered(undefined)
          readSoon(undefined, 0)
        }}
        onKeyDown={(event) => {
          const id = stateUnder(event.target)
          if (id === undefined || !(event.target instanceof HTMLElement)) return
          if (event.key === "Enter" || event.key === " ") {
            event.preventDefault()
            choose(id)
            return
          }
          if (event.key === "Tab" && !event.shiftKey && id === reading) {
            // An open box comes next, wherever it sits in the page.
            const root = event.target.getRootNode()
            const box = root instanceof ShadowRoot || root instanceof Document ? root.querySelector(BOX) : null
            if (!(box instanceof HTMLElement)) return
            event.preventDefault()
            box.focus()
            return
          }
          const next = neighbour(event.target, event.key)
          if (next === undefined) return
          event.preventDefault()
          next.focus()
        }}
        onNodeMouseEnter={(_, node) => {
          setHovered(node.data.state.id)
          readSoon(node.data.state.id, 200)
        }}
        onNodeMouseLeave={() => {
          setHovered(undefined)
          readSoon(undefined, 200)
        }}
        onPaneClick={() => {
          onSelect(undefined)
          closeDetails()
        }}
        className="@container"
        onTouchStartCapture={(event) => event.touches.length < 2 && event.stopPropagation()}
        data-compact
      >
        <Background variant={BackgroundVariant.Cross} gap={32} size={5} lineWidth={1} />
        {root && <EmbedView root={root} size={size} active={simulation.active} />}
        {link !== undefined && (
          <Panel position="top-right" className="!m-3 max-w-[calc(100%-1.5rem)]">
            <a
              href={link.href}
              target="_blank"
              rel="noreferrer"
              data-outline
              className={cn(
                chrome,
                "h-9 gap-2 px-3 text-foreground underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sc-active"
              )}
            >
              <CodeXmlIcon aria-hidden className="size-4 shrink-0 text-muted-foreground" />
              <span className="sr-only">Open the source: </span>
              <span className="truncate font-mono text-xs">{link.label}</span>
            </a>
          </Panel>
        )}
        <Panel position="bottom-left" className="!m-3">
          <div part="controls" data-outline className={cn(chrome, "gap-0.5 p-1")}>
            {onReset !== undefined && (
              <>
                <Control label="Undo the last event" disabled={onBack === undefined} onClick={onBack}>
                  <Undo2Icon className="size-4" />
                </Control>
                <Control label="Reset simulation" onClick={() => void onReset()}>
                  <RotateCcwIcon className="size-4" />
                </Control>
                {divider}
              </>
            )}
            <Control
              label="Inspect states"
              aria-pressed={tool === "select"}
              onClick={() => setTool(tool === "select" ? "simulate" : "select")}
            >
              <MousePointer2Icon className="size-4" />
            </Control>
            {onReset !== undefined && (
              <Paths
                graph={graph}
                opened={opened}
                onWalk={(id) => void onReset().then(() => setDestination(id))}
                className={iconButton}
              />
            )}
            {key}
            {divider}
            {/* Below 28rem the bar would cross the chart: fit and pinch there. */}
            <ZoomControls />
            <span className="flex items-center @max-md:hidden">
              <Control
                label={direction === "DOWN" ? "Lay out left to right" : "Lay out top to bottom"}
                onClick={() => setDirection(direction === "DOWN" ? "RIGHT" : "DOWN")}
              >
                {direction === "DOWN" ? <ArrowRightIcon className="size-4" /> : <ArrowDownIcon className="size-4" />}
              </Control>
            </span>
            {/* Hidden where the page can't go fullscreen: an iframe without allow="fullscreen", or an iPhone. */}
            {document.fullscreenEnabled && <FullscreenToggle />}
          </div>
        </Panel>
      </ReactFlow>
    </CanvasContext>
  )
}
