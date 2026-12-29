import {
  Background,
  BackgroundVariant,
  BaseEdge,
  EdgeLabelRenderer,
  Handle,
  Panel,
  Position,
  ReactFlow,
  useReactFlow,
  useStore
} from "@xyflow/react"
import {
  ChevronDownIcon,
  ChevronRightIcon,
  CircleCheckIcon,
  CircleDotIcon,
  CircleHelpIcon,
  CircleXIcon,
  ClockIcon,
  ExpandIcon,
  HandIcon,
  LockIcon,
  LockOpenIcon,
  MaximizeIcon,
  MousePointer2Icon,
  PlayIcon,
  RotateCcwIcon,
  ShrinkIcon,
  SlidersHorizontalIcon,
  TriangleAlertIcon,
  WorkflowIcon
} from "lucide-react"
import { createContext, use, useEffect, useRef, useState } from "react"

import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { cn } from "@/lib/utils"

import { RING, figureOf, outlineInset, outlinePath, ringReach, tagColor } from "./figure"
import { finalTone } from "./final-tone"
import { EmbedView, fullscreenTarget } from "./EmbedView"
import { EDITOR_INSET, EMBED_INSET, MAX_FIT, ZOOM, roomier, shorten } from "./geometry"
import { SIZE, descriptionLines, layout } from "./layout"

import type { Change } from "./diff"
import type { Figure } from "./figure"
import type { FinalTone } from "./final-tone"

import type { ChartSize, Inset, Size } from "./geometry"
import type { Direction, Laidout, Point, StateFlowNode, TransitionFlowEdge } from "./layout"
import type { MachineGraph, StateGraphEdge } from "@/machine/graph"
import type { EdgeProps, NodeProps } from "@xyflow/react"

export type Tool = "select" | "pan" | "simulate"

export interface Simulation {
  /** Active state ids; empty when no simulation is running. */
  readonly active: ReadonlySet<string>
  /** JSON of every event the active states accept right now. */
  readonly enabled: ReadonlySet<string>
  readonly send: (eventJson: string) => void
}

interface CanvasState extends Simulation {
  readonly tool: Tool
  readonly selected: string | undefined
  readonly compact: boolean
  /** How often each edge was taken, by edge id, when the page passed counts. */
  readonly counts: ReadonlyMap<string, number>
  /** Edges the replayed events took, drawn as the path so far. */
  readonly taken: ReadonlySet<string>
  /** A diff's added and removed states and edges, by id. */
  readonly changes: ReadonlyMap<string, Change>
  /** A CSS colour the page gave a state, by state id. */
  readonly colors: ReadonlyMap<string, string>
}

const CanvasContext = createContext<CanvasState>({
  active: new Set(),
  enabled: new Set(),
  send: () => {},
  tool: "simulate",
  selected: undefined,
  compact: false,
  counts: new Map(),
  taken: new Set(),
  changes: new Map(),
  colors: new Map()
})

const CHANGE_COLOR = { added: "var(--sc-added)", removed: "var(--sc-removed)" } satisfies Record<Change, string>

/** A state drawn in `color`: a wash of it for the fill, the colour itself for the border, a deeper shade for text. */
const tint = (color: string) => ({
  backgroundColor: `color-mix(in oklab, ${color} 22%, var(--sc-canvas))`,
  borderColor: color,
  color: `color-mix(in oklab, ${color} 40%, var(--sc-node-fg))`
})

interface FlagProps {
  readonly tone: "warn" | "inferred"
  readonly icon: React.ReactNode
  readonly tip: string
}

/** Small corner badge for states that need attention. */
function Flag({ tone, icon, tip }: FlagProps) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span
          role="img"
          aria-label={tip}
          className={cn(
            "absolute -top-3 -right-3 z-10 flex size-5 items-center justify-center rounded-full text-white ring-2 ring-sc-canvas dark:text-black",
            tone === "warn" ? "bg-sc-warn" : "bg-sc-inferred"
          )}
        >
          {icon}
        </span>
      </TooltipTrigger>
      <TooltipContent>{tip}</TooltipContent>
    </Tooltip>
  )
}

interface InitialMarkerProps {
  readonly figure: Figure | undefined
  readonly width: number
  readonly height: number
  /** The state is active or selected. */
  readonly marked: boolean
}

/** The dot-and-arrow that marks a parent's initial state: its tip on the state's outline, or on the mark around it. */
function InitialMarker({ figure, width, height, marked }: InitialMarkerProps) {
  // Near the top of a box; a quarter of the way down a shape, where its left side faces the arrow.
  const y = figure === undefined ? 8 : height / 4
  const inset = outlineInset(figure, "left", y, width, height)
  const reach = marked ? ringReach(figure, "left", y, width, height) : 0
  // Clear of the mark, it moves out while that keeps the dot inside the parent, then the arrow shortens.
  const shift = Math.min(reach, inset)
  const tip = 26 - (reach - shift)
  return (
    <svg
      aria-label="initial state"
      className="absolute overflow-visible text-sc-edge"
      style={{ left: inset - shift - 26, top: y - 23 }}
      width="28"
      height="30"
      viewBox="0 0 28 30"
    >
      <circle cx="5" cy="5" r="4.5" fill="currentColor" />
      <path d={`M5 10 C5 19 ${tip - 14} 23 ${tip - 6} 23`} fill="none" stroke="currentColor" strokeWidth="2" />
      <path d={`M${tip - 7} 18.5 L${tip} 23 L${tip - 7} 27.5 z`} fill="currentColor" />
    </svg>
  )
}

function Chips({ invokes }: { readonly invokes: ReadonlyArray<string> }) {
  if (invokes.length === 0) return null
  return (
    <div className="flex flex-col items-start gap-1.5">
      {invokes.map((src) => (
        <span
          key={src}
          className="flex h-6 items-center gap-1.5 rounded-[5px] border border-sc-node-border/40 bg-sc-canvas/70 px-2 font-mono text-xs text-sc-node-fg/85"
        >
          <WorkflowIcon className="size-3.5 opacity-70" />
          <span className="opacity-60">invoke</span> {src}
        </span>
      ))}
    </div>
  )
}

const tag =
  "shrink-0 rounded-[4px] bg-sc-canvas px-1.5 py-0.5 text-[11px] font-semibold tracking-wide text-sc-node-fg/70 uppercase"

/** While a simulation runs, what the active states can't reach steps back. */
const dimmed = "opacity-60"

interface Paint {
  readonly fill: string
  readonly stroke: string
  readonly fg: string
}

/** A shaped state's colours as CSS values: its outline is an SVG path, not a border. */
function figurePaint(isUnreachable: boolean, color: string | undefined, finalKind: FinalTone | undefined): Paint {
  if (isUnreachable) return { fill: "var(--sc-warn-fill)", stroke: "var(--sc-warn-border)", fg: "var(--sc-warn-fg)" }
  if (color !== undefined) {
    const { backgroundColor, borderColor, color: fg } = tint(color)
    return { fill: backgroundColor, stroke: borderColor, fg }
  }
  // Below the state's own colours, the theme's `--autoviz-shape-<name>` (see styles.css) wins.
  const base =
    finalKind === "errorFinal"
      ? { fill: "var(--sc-error-final-fill)", stroke: "var(--sc-error-final-border)", fg: "var(--sc-error-final-fg)" }
      : finalKind === "final"
        ? { fill: "var(--sc-final-fill)", stroke: "var(--sc-final-border)", fg: "var(--sc-final-fg)" }
        : {
            fill: "var(--sc-node)",
            stroke: "color-mix(in oklab, var(--sc-node-border) 25%, transparent)",
            fg: "var(--sc-node-fg)"
          }
  return {
    fill: `var(--sc-figure-fill, ${base.fill})`,
    stroke: `var(--sc-figure, ${base.stroke})`,
    fg: `var(--sc-figure-fg, ${base.fg})`
  }
}

interface FigureOutlineProps {
  readonly figure: Figure
  readonly width: number
  readonly height: number
  readonly paint: Paint
  readonly dashed: boolean
  readonly active: boolean
  readonly selected: boolean
}

/** Drawn behind the state's content and never clipped, so badges, markers and rings stay visible. */
function FigureOutline({ figure, width, height, paint, dashed, active, selected }: FigureOutlineProps) {
  const outline = outlinePath(figure, 0, 0, width, height)
  // Both marks end where the lines stop. Selected and active: the ring, dashed.
  const reach = RING.gap + RING.width
  const gap = active ? RING.gap : reach - 2
  return (
    <svg aria-hidden className="pointer-events-none absolute inset-0 -z-10 size-full overflow-visible drop-shadow-md">
      {/* Marks are strokes of the outline itself with the state drawn on top: the same distance off every side. */}
      {(active || selected) && (
        <g fill="none" strokeLinejoin="round">
          <path
            d={outline}
            stroke={active ? "var(--sc-active)" : "var(--sc-node-fg)"}
            strokeOpacity={active ? undefined : 0.5}
            strokeWidth={2 * reach}
            strokeDasharray={selected ? "6 4" : undefined}
          />
          <path d={outline} stroke="var(--sc-canvas)" strokeWidth={2 * gap} />
        </g>
      )}
      <path
        d={outlinePath(figure, 1, 1, width - 2, height - 2)}
        fill={paint.fill}
        stroke={paint.stroke}
        strokeWidth={2}
        strokeDasharray={dashed ? "6 4" : undefined}
      />
    </svg>
  )
}

function StateNodeView({ data, width = 0, height = 0 }: NodeProps<StateFlowNode>) {
  const { state, machineId, isRoot, isInitial, isRegion, isUnreachable, hasUnresolved } = data
  const { active, selected, compact, changes, colors } = use(CanvasContext)
  const change = changes.get(state.id)
  // A diff's marks win over the page's colours, and those over the state's own `color:` tag.
  const color = change === undefined ? (colors.get(state.id) ?? tagColor(state.tags)) : CHANGE_COLOR[change]
  const isActive = active.has(state.id)
  const isDimmed = active.size > 0 && !isActive
  const isSelected = selected === state.id
  const isParent = state.children.length > 0
  const figure = isParent ? undefined : figureOf(state.tags)
  const decorations = (
    <>
      <Handle type="target" position={Position.Left} className="!invisible" />
      <Handle type="source" position={Position.Right} className="!invisible" />
      {isInitial && (
        <InitialMarker figure={figure} width={width} height={height} marked={!isParent && (isActive || isSelected)} />
      )}
      {isUnreachable && (
        <Flag
          tone="warn"
          icon={<TriangleAlertIcon className="size-2.5" strokeWidth={3} />}
          tip="Unreachable: nothing transitions here."
        />
      )}
      {hasUnresolved && (
        <Flag
          tone="inferred"
          icon={<CircleHelpIcon className="size-3" strokeWidth={2.5} />}
          tip="A transition function here computes its target; the graph can't show where it goes."
        />
      )}
    </>
  )
  // Inspecting is a quieter mark than being active: a dashed outline, blue only on an active state's ring.
  const ring =
    isSelected &&
    (isActive && !isParent ? "outline-dashed" : "outline-2 outline-offset-4 outline-dashed outline-sc-node-fg/50")

  if (isParent) {
    return (
      <div
        role="group"
        aria-label={state.key || machineId}
        aria-current={isActive || undefined}
        className={cn(
          "relative h-full w-full rounded-[8px]",
          isRoot ? "bg-transparent" : "border-[3px] border-sc-parent-border bg-sc-parent/70",
          isRegion && "border-2 border-dashed",
          change === "removed" && "border-dashed opacity-70",
          isDimmed && !isRoot && dimmed,
          ring
        )}
        style={color === undefined || isRoot ? undefined : { borderColor: color }}
      >
        {decorations}
        {!(compact && isRoot) && (
          <div
            className={cn(
              "pointer-events-auto flex items-center gap-2 px-3.5 text-sc-node-fg",
              // The machine gets a filled title bar, other parents a light header.
              isRoot
                ? "rounded-[6px] bg-sc-header"
                : "rounded-t-[5px] border-b-2 border-sc-parent-border bg-sc-parent-header"
            )}
            style={{ height: SIZE.headerHeight }}
          >
            <ChevronDownIcon className="size-4 opacity-60" />
            <span className="truncate text-base font-semibold tracking-tight">{state.key || machineId}</span>
            {isRoot && <span className={tag}>machine</span>}
            {state.kind === "parallel" && <span className={tag}>parallel</span>}
          </div>
        )}
        {state.invokes.length > 0 && (
          <div className="px-3 pt-2">
            <Chips invokes={state.invokes} />
          </div>
        )}
      </div>
    )
  }

  const finalKind = state.kind === "final" ? finalTone(state.tags) : undefined
  const lines = descriptionLines(state)
  const paint = figurePaint(isUnreachable, color, finalKind)
  const tone = isUnreachable
    ? "border-sc-warn-border bg-sc-warn-fill text-sc-warn-fg"
    : color !== undefined
      ? "border-2"
      : finalKind === "errorFinal"
        ? "border-sc-error-final-border bg-sc-error-final-fill text-sc-error-final-fg"
        : finalKind === "final"
          ? "border-sc-final-border bg-sc-final-fill text-sc-final-fg"
          : "border-sc-node-border/25 bg-sc-node text-sc-node-fg"
  return (
    <div
      role="group"
      aria-label={state.key}
      aria-current={isActive || undefined}
      aria-description={change === undefined ? undefined : `${change} in this change`}
      data-figure={figure}
      className={cn(
        "relative flex h-full w-full flex-col justify-center gap-1",
        figure === undefined
          ? ["rounded-[6px] border shadow-md", tone, change === "removed" && "border-dashed"]
          : "isolate items-center text-center",
        change === "removed" && "opacity-70",
        // The active mark: a 4px blue ring standing 2px off the state.
        isActive && figure === undefined && "outline-4 outline-offset-2 outline-sc-active",
        isDimmed && dimmed,
        figure === undefined && ring
      )}
      style={
        figure === undefined
          ? { paddingInline: SIZE.leafPadX, ...(color === undefined || isUnreachable ? undefined : tint(color)) }
          : { paddingInline: SIZE.leafPadX, color: paint.fg }
      }
    >
      {figure !== undefined && (
        <FigureOutline
          figure={figure}
          width={width}
          height={height}
          paint={paint}
          dashed={change === "removed"}
          active={isActive}
          selected={isSelected}
        />
      )}
      {decorations}
      <div className="flex items-center gap-2" style={{ height: state.invokes.length > 0 ? 30 : undefined }}>
        {finalKind === "errorFinal" ? (
          <CircleXIcon className="size-5 shrink-0" strokeWidth={2.5} />
        ) : finalKind === "final" ? (
          <CircleDotIcon className="size-5 shrink-0" strokeWidth={2.5} />
        ) : null}
        <span
          className={cn(
            "truncate text-xl leading-none font-semibold tracking-tight",
            change === "removed" && "line-through"
          )}
        >
          {state.key}
        </span>
      </div>
      {lines.length > 0 && (
        // Broken where the layout measured it, so the state is exactly as tall as its text.
        <p className="text-[13px] font-normal opacity-75" style={{ lineHeight: `${SIZE.descriptionLine}px` }}>
          {lines.map((line, i) => (
            <span key={i} className="block whitespace-nowrap">
              {line}
            </span>
          ))}
        </p>
      )}
      <Chips invokes={state.invokes} />
    </div>
  )
}

/** An orthogonal polyline with rounded corners. */
function roundedPath(points: ReadonlyArray<Point>, radius = 8): string {
  const [first, ...rest] = points
  if (first === undefined) return ""
  let d = `M ${first.x} ${first.y}`
  rest.forEach((point, i) => {
    const prev = points[i]
    const next = rest[i + 1]
    if (prev === undefined || next === undefined) {
      d += ` L ${point.x} ${point.y}`
      return
    }
    const inLen = Math.hypot(point.x - prev.x, point.y - prev.y)
    const outLen = Math.hypot(next.x - point.x, next.y - point.y)
    const r = Math.min(radius, inLen / 2, outLen / 2)
    const before = { x: point.x - ((point.x - prev.x) / inLen) * r, y: point.y - ((point.y - prev.y) / inLen) * r }
    const after = { x: point.x + ((next.x - point.x) / outLen) * r, y: point.y + ((next.y - point.y) / outLen) * r }
    d += ` L ${before.x} ${before.y} Q ${point.x} ${point.y} ${after.x} ${after.y}`
  })
  return d
}

const KIND_ICON = { after: ClockIcon, done: CircleCheckIcon, error: CircleXIcon } as const

function PillIcon({ edge }: { readonly edge: StateGraphEdge }) {
  if (edge.branch !== undefined) {
    return (
      <span className="relative flex size-[18px] items-center justify-center">
        <span className="absolute inset-[2px] rotate-45 rounded-[3px] bg-current" />
        <span className="relative text-[10px] font-bold text-sc-pill">{edge.branch}</span>
      </span>
    )
  }
  if (edge.kind === "after" || edge.kind === "done" || edge.kind === "error") {
    const Icon = KIND_ICON[edge.kind]
    return <Icon className="size-3.5 opacity-70" strokeWidth={2.5} />
  }
  return null
}

function TransitionEdgeView({ id, data }: EdgeProps<TransitionFlowEdge>) {
  const { active, selected, enabled, send, tool, counts, taken, changes } = use(CanvasContext)
  if (data === undefined) return null
  const { edge, points, rings, label } = data
  const change = changes.get(edge.id)
  const live = active.has(edge.source)
  const count = counts.get(edge.id)
  const isTaken = taken.has(edge.id)
  // A transition the counts say nobody took: a path the code allows that real runs never followed.
  const isUnused = count === 0
  const isDimmed = active.size > 0 && !live && !isTaken
  const canSend = tool === "simulate" && live && edge.eventJson !== undefined && enabled.has(edge.eventJson)
  // An active or selected state is marked around its outline: the line stops at the mark.
  const marked = (id: string) => active.has(id) || selected === id
  const path = roundedPath(
    shorten(points, marked(edge.source) ? rings.source : 0, marked(edge.target) ? rings.target : 0)
  )
  return (
    <g className={isDimmed ? dimmed : undefined}>
      {/* The casing: a canvas-coloured band under the line, so lines read where they cross. */}
      <path d={path} fill="none" stroke="var(--sc-casing)" strokeWidth={6} strokeLinejoin="round" />
      <BaseEdge
        id={id}
        path={path}
        markerEnd="url(#sc-arrow)"
        style={{
          stroke: isTaken ? "var(--sc-active)" : change === undefined ? "var(--sc-edge)" : CHANGE_COLOR[change],
          strokeWidth: isTaken || change !== undefined ? 2.5 : 1.5,
          strokeDasharray: isUnused ? "2 5" : edge.inferred || change === "removed" ? "6 5" : undefined
        }}
      />
      <EdgeLabelRenderer>
        <button
          type="button"
          disabled={!canSend}
          aria-label={[
            edge.branch === undefined ? edge.label : `${edge.label} (branch ${edge.branch})`,
            count === undefined ? undefined : `taken ${count.toLocaleString()} times`,
            change === undefined ? undefined : `${change} in this change`,
            isTaken ? "on the replayed path" : undefined
          ]
            .filter(Boolean)
            .join(", ")}
          onClick={() => edge.eventJson !== undefined && send(edge.eventJson)}
          title={edge.inferred ? "Target read from a transition function" : edge.eventJson}
          className={cn(
            "nodrag nopan pointer-events-auto absolute flex items-center justify-center gap-1.5 rounded-full border font-semibold whitespace-nowrap",
            "bg-sc-pill text-sm shadow-sm",
            // Dim by colour, not opacity: the pill sits on its line and must hide it.
            isDimmed || isUnused
              ? "border-sc-node-border/20 text-sc-pill-fg/60"
              : "border-sc-node-border/40 text-sc-pill-fg",
            isTaken && "border-sc-active",
            isUnused && "border-dashed",
            change === "removed" && "border-dashed line-through",
            edge.kind === "always" && "italic",
            edge.inferred && "border-dashed",
            // Sendable now: a solid blue pill.
            canSend &&
              "cursor-pointer border-sc-active bg-sc-active text-sc-casing hover:brightness-110 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sc-active"
          )}
          style={{
            ...(change === undefined || canSend ? undefined : { borderColor: CHANGE_COLOR[change], borderWidth: 2 }),
            transform: `translate(${label.x}px, ${label.y}px)`,
            width: label.width,
            height: SIZE.pillHeight,
            paddingInline: SIZE.pillPadX
          }}
        >
          <PillIcon edge={edge} />
          {edge.label}
          {count !== undefined && (
            <span
              aria-hidden
              className="rounded-full bg-sc-node font-mono text-xs text-sc-node-fg tabular-nums"
              style={{ paddingInline: SIZE.countPadX }}
            >
              {count.toLocaleString()}
            </span>
          )}
        </button>
      </EdgeLabelRenderer>
    </g>
  )
}

const nodeTypes = { state: StateNodeView }
const edgeTypes = { transition: TransitionEdgeView }

function ArrowMarkers() {
  // Marker units scale with the 1.5px stroke: 5 units draw a 7.5px head.
  return (
    <svg className="absolute size-0">
      <defs>
        <marker
          id="sc-arrow"
          viewBox="0 0 10 10"
          refX="9"
          refY="5"
          markerWidth="5"
          markerHeight="5"
          orient="auto-start-reverse"
        >
          <path d="M 0 0.5 L 10 5 L 0 9.5 z" fill="var(--sc-edge)" />
        </marker>
      </defs>
    </svg>
  )
}

const chrome = "flex items-center rounded-lg border bg-background/95 shadow-sm backdrop-blur"
const iconButton =
  "flex size-8 items-center justify-center rounded-md text-muted-foreground transition-[color,background-color,scale] duration-150 ease-out hover:bg-accent hover:text-foreground active:scale-[0.97]"

const fitOptions = ({ x, top, bottom }: Inset) =>
  ({ padding: { x: `${x}px`, top: `${top}px`, bottom: `${bottom}px` }, maxZoom: MAX_FIT }) as const
const FIT = fitOptions(EDITOR_INSET)
const EMBED_FIT = fitOptions(EMBED_INSET)

/** Refit when the canvas changes size: a column shown, hidden or dragged. */
function FitOnResize() {
  const flow = useReactFlow()
  const width = useStore((store) => store.width)
  const height = useStore((store) => store.height)
  useEffect(() => {
    void flow.fitView(FIT)
  }, [flow, width, height])
  return null
}

interface ZoomControlsProps {
  readonly locked: boolean
  readonly onLock: () => void
}

function ZoomControls({ locked, onLock }: ZoomControlsProps) {
  const flow = useReactFlow()
  const fit = use(CanvasContext).compact ? EMBED_FIT : FIT
  const zoom = useStore((store) => store.transform[2])
  return (
    <div className={cn(chrome, "gap-0.5 p-1")}>
      <button
        type="button"
        aria-label="Reset zoom to 100%"
        className="h-8 min-w-14 rounded-md px-2 text-sm font-medium tabular-nums hover:bg-accent"
        onClick={() => void flow.zoomTo(1, { duration: 200 })}
      >
        {Math.round(zoom * 100)}%
      </button>
      <button
        type="button"
        aria-label="Fit to screen"
        className={iconButton}
        onClick={() => void flow.fitView({ ...fit, duration: 250 })}
      >
        <MaximizeIcon className="size-4" />
      </button>
      <button
        type="button"
        aria-label={locked ? "Unlock canvas" : "Lock canvas"}
        className={iconButton}
        onClick={onLock}
      >
        {locked ? <LockIcon className="size-4" /> : <LockOpenIcon className="size-4" />}
      </button>
    </div>
  )
}

/** Shows the embed full screen. EmbedView refits the chart when the element grows or shrinks back. */
function FullscreenToggle() {
  const button = useRef<HTMLButtonElement>(null)
  const [full, setFull] = useState(false)
  useEffect(() => {
    const sync = () =>
      setFull(button.current !== null && document.fullscreenElement === fullscreenTarget(button.current))
    document.addEventListener("fullscreenchange", sync)
    return () => document.removeEventListener("fullscreenchange", sync)
  }, [])
  return (
    <button
      ref={button}
      type="button"
      aria-label={full ? "Exit full screen" : "Full screen"}
      className={cn(chrome, iconButton, "size-10")}
      onClick={(event) =>
        void (full ? document.exitFullscreen() : fullscreenTarget(event.currentTarget)?.requestFullscreen())
      }
    >
      {full ? <ShrinkIcon className="size-4" /> : <ExpandIcon className="size-4" />}
    </button>
  )
}

const TOOLS = [
  { value: "select", label: "Inspect states", icon: MousePointer2Icon },
  { value: "pan", label: "Pan", icon: HandIcon },
  { value: "simulate", label: "Simulate: click events to send them", icon: PlayIcon }
] as const

interface ToolsProps {
  readonly tool: Tool
  readonly onTool: (tool: Tool) => void
  readonly onReset: () => void
}

function Tools({ tool, onTool, onReset }: ToolsProps) {
  return (
    <div className={cn(chrome, "gap-0.5 p-1")}>
      {TOOLS.map(({ value, label, icon: Icon }) => (
        <Tooltip key={value}>
          <TooltipTrigger asChild>
            <button
              type="button"
              aria-label={label}
              aria-pressed={tool === value}
              onClick={() => onTool(value)}
              className={cn(
                iconButton,
                "size-9",
                tool === value && "bg-sc-active-fill text-sc-active hover:bg-sc-active-fill hover:text-sc-active"
              )}
            >
              <Icon className="size-[18px]" />
            </button>
          </TooltipTrigger>
          <TooltipContent side="top">{label}</TooltipContent>
        </Tooltip>
      ))}
      <span aria-hidden className="mx-0.5 h-5 w-px bg-border" />
      <Tooltip>
        <TooltipTrigger asChild>
          <button type="button" aria-label="Reset simulation" onClick={onReset} className={cn(iconButton, "size-9")}>
            <RotateCcwIcon className="size-[18px]" />
          </button>
        </TooltipTrigger>
        <TooltipContent side="top">Reset simulation</TooltipContent>
      </Tooltip>
    </div>
  )
}

interface SettingsProps {
  readonly direction: Direction
  readonly onDirection: (direction: Direction) => void
}

function Settings({ direction, onDirection }: SettingsProps) {
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button type="button" aria-label="Canvas settings" className={cn(chrome, iconButton, "size-10")}>
          <SlidersHorizontalIcon className="size-4" />
        </button>
      </PopoverTrigger>
      <PopoverContent side="top" align="end" className="w-64">
        <p className="mb-2 text-xs font-medium text-muted-foreground">Layout direction</p>
        <ToggleGroup
          type="single"
          variant="outline"
          size="sm"
          value={direction}
          onValueChange={(value) => (value === "RIGHT" || value === "DOWN") && onDirection(value)}
          className="w-full"
        >
          <ToggleGroupItem value="RIGHT" className="flex-1">
            Left to right
          </ToggleGroupItem>
          <ToggleGroupItem value="DOWN" className="flex-1">
            Top to bottom
          </ToggleGroupItem>
        </ToggleGroup>
      </PopoverContent>
    </Popover>
  )
}

export interface CanvasProps {
  readonly graph: MachineGraph
  readonly simulation: Simulation
  readonly selected: string | undefined
  readonly onSelect: (stateId: string | undefined) => void
  /** Breadcrumb trail after the machine: the selected or deepest active state. */
  readonly trail: ReadonlyArray<string>
  readonly onReset: () => void
  /** For embeds, where the page names the machine: no breadcrumb, and no title bar on the machine. */
  readonly compact?: boolean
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
  /** For embeds: how large the chart opens. */
  readonly size?: ChartSize
  /** The laid-out chart's size, each time it is laid out. */
  readonly onLayout?: (size: { readonly width: number; readonly height: number }) => void
}

const NO_COUNTS: ReadonlyMap<string, number> = new Map()
const NOT_TAKEN: ReadonlySet<string> = new Set()
const NO_CHANGES: ReadonlyMap<string, Change> = new Map()
const NO_COLORS: ReadonlyMap<string, string> = new Map()

export function Canvas({
  graph,
  simulation,
  selected,
  onSelect,
  trail,
  onReset,
  compact = false,
  initialDirection = "RIGHT",
  counts = NO_COUNTS,
  taken = NOT_TAKEN,
  changes = NO_CHANGES,
  colors = NO_COLORS,
  onLayout,
  fitArea,
  size
}: CanvasProps) {
  // Undefined until AUTO has picked one.
  const [direction, setDirection] = useState<Direction | undefined>(
    initialDirection === "AUTO" ? undefined : initialDirection
  )
  const [tool, setTool] = useState<Tool>("simulate")
  const [locked, setLocked] = useState(false)
  const [laidout, setLaidout] = useState<Laidout | undefined>()
  // Shown in place of the chart when a layout throws.
  const [layoutError, setLayoutError] = useState<string | undefined>()
  const failed = (cause: unknown) =>
    setLayoutError(`The chart couldn't be laid out: ${cause instanceof Error ? cause.message : String(cause)}`)

  // AUTO: lay out both ways and pick, then lay out the pick as usual (layouts of a docs-sized machine take
  // milliseconds; keeping one effect path is worth the third).
  useEffect(() => {
    if (direction !== undefined) return
    let cancelled = false
    const sizeOf = (laid: Laidout): Size => ({ width: laid.nodes[0]?.width ?? 1, height: laid.nodes[0]?.height ?? 1 })
    void Promise.all([
      layout(graph, "RIGHT", !compact, counts, changes),
      layout(graph, "DOWN", !compact, counts, changes)
    ]).then(
      ([right, down]) => {
        if (cancelled) return
        const area = fitArea?.()
        setDirection(
          area === undefined || area.width === 0
            ? "RIGHT"
            : roomier(sizeOf(right), sizeOf(down), area, compact ? EMBED_INSET : EDITOR_INSET, MAX_FIT)
        )
      },
      (cause: unknown) => !cancelled && failed(cause)
    )
    return () => {
      cancelled = true
    }
  }, [graph, direction, compact, counts, changes, fitArea])

  useEffect(() => {
    if (direction === undefined) return
    let cancelled = false
    void layout(graph, direction, !compact, counts, changes).then(
      (result) => {
        if (cancelled) return
        setLayoutError(undefined)
        setLaidout(result)
        const root = result.nodes[0]
        if (root) onLayout?.({ width: root.width ?? 0, height: root.height ?? 0 })
      },
      (cause: unknown) => !cancelled && failed(cause)
    )
    return () => {
      cancelled = true
    }
  }, [graph, direction, compact, counts, changes, onLayout])

  if (layoutError !== undefined)
    return (
      <p role="alert" className="h-full bg-sc-canvas p-4 font-mono text-sm text-destructive">
        {layoutError}
      </p>
    )
  if (laidout === undefined) return <div className="h-full bg-sc-canvas" />
  const [root] = laidout.nodes
  return (
    <CanvasContext value={{ ...simulation, tool, selected, compact, counts, taken, changes, colors }}>
      <ArrowMarkers />
      <ReactFlow
        key={`${graph.id}:${direction}`}
        nodes={[...laidout.nodes]}
        edges={[...laidout.edges]}
        nodeTypes={nodeTypes}
        edgeTypes={edgeTypes}
        // EmbedView places an embed's chart.
        fitView={!compact}
        fitViewOptions={FIT}
        minZoom={ZOOM.min}
        maxZoom={ZOOM.max}
        nodesConnectable={false}
        nodesDraggable={false}
        elementsSelectable={false}
        panOnDrag={!locked && tool !== "select"}
        // In a docs page the wheel and a one-finger swipe scroll the page (styles.css hands vertical
        // swipes to the browser); two fingers pan and pinch the chart.
        panOnScroll={!locked && !compact}
        preventScrolling={!compact}
        zoomOnScroll={false}
        zoomOnPinch={!locked}
        zoomOnDoubleClick={false}
        onNodeClick={(_, node) => onSelect(node.data.state.id)}
        onPaneClick={() => onSelect(undefined)}
        className="@container"
        onTouchStartCapture={(event) => compact && event.touches.length < 2 && event.stopPropagation()}
        data-tool={tool}
        data-compact={compact || undefined}
      >
        <Background variant={BackgroundVariant.Lines} gap={24} lineWidth={1} />
        {compact ? root && <EmbedView root={root} size={size} active={simulation.active} /> : <FitOnResize />}
        {!compact && (
          <Panel position="top-left" className="!m-3">
            <nav aria-label="Breadcrumb" className={cn(chrome, "h-9 gap-1 px-3 text-sm")}>
              <span className="text-muted-foreground">root</span>
              {[graph.id, ...trail].map((part, i, all) => (
                <span key={`${i}:${part}`} className="flex items-center gap-1">
                  <ChevronRightIcon className="size-3.5 text-muted-foreground" />
                  <span className={cn(i === all.length - 1 ? "font-medium text-foreground" : "text-muted-foreground")}>
                    {part}
                  </span>
                </span>
              ))}
            </nav>
          </Panel>
        )}
        {/* Hidden where the page can't go fullscreen: an iframe without allow="fullscreen", or an iPhone. */}
        {compact && document.fullscreenEnabled && (
          <Panel position="top-right" className="!m-3">
            <FullscreenToggle />
          </Panel>
        )}
        {/* Below 28rem the three toolbars would overlap: keep the tools, pinch or refit for zoom. */}
        <Panel position="bottom-left" className="!m-3 @max-md:hidden">
          <ZoomControls locked={locked} onLock={() => setLocked((value) => !value)} />
        </Panel>
        <Panel position="bottom-center" className="!m-3">
          <Tools tool={tool} onTool={setTool} onReset={onReset} />
        </Panel>
        <Panel position="bottom-right" className="!m-3 @max-md:hidden">
          <Settings direction={direction ?? "RIGHT"} onDirection={setDirection} />
        </Panel>
      </ReactFlow>
    </CanvasContext>
  )
}
