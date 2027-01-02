import { BaseEdge, EdgeLabelRenderer } from "@xyflow/react"
import { CircleCheckIcon, CircleXIcon, ClockIcon } from "lucide-react"
import { use } from "react"

import { cn } from "@/lib/utils"

import { branchName, eventName, guardLabel, shorten } from "./geometry"
import { markReach } from "./figure"
import { SIZE } from "./layout"
import { CHANGE_COLOR, CanvasContext, dimmed } from "./canvas-context"

import type { Point, TransitionFlowEdge } from "./layout"
import type { StateGraphEdge } from "@/machine/graph"
import type { EdgeProps } from "@xyflow/react"

/** Events whose dots have arrived: a chart drawn again (a new direction, full screen) doesn't send them twice. */
const arrived = new WeakSet<ReadonlySet<string>>()
const travels = new WeakMap<ReadonlySet<string>, number>()
let travelled = 0
/** A number for each event's set of edges, so its dots are drawn afresh and travel once. */
function travelOf(fired: ReadonlySet<string>): number {
  const known = travels.get(fired) ?? ++travelled
  travels.set(fired, known)
  return known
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

function PillIcon({ edge, sendable }: { readonly edge: StateGraphEdge; readonly sendable: boolean }) {
  if (edge.branch !== undefined) {
    return (
      <span className="relative flex size-[18px] items-center justify-center">
        <span className="absolute inset-[2px] rotate-45 rounded-[3px] bg-current" />
        {/* The number shows through the diamond in the colour of the label behind it. */}
        {/* Drawn by CSS, not written as text: the button's name is the event, which "1 FAIL" would not match. */}
        <span
          data-branch={edge.branch}
          className={cn(
            "relative text-[10px] font-bold before:content-[attr(data-branch)]",
            sendable ? "text-sc-active" : "text-sc-pill"
          )}
        />
      </span>
    )
  }
  if (edge.kind === "after" || edge.kind === "done" || edge.kind === "error") {
    const Icon = KIND_ICON[edge.kind]
    return <Icon className="size-3.5" strokeWidth={2.5} />
  }
  return null
}

export function TransitionEdgeView({ id, data }: EdgeProps<TransitionFlowEdge>) {
  const { active, selected, enabled, send, tool, counts, taken, changes, colors, fired, route, focus } =
    use(CanvasContext)
  if (data === undefined) return null
  const { edge, points, rings, apart, label } = data
  const change = changes.get(edge.id)
  const live = active.has(edge.source)
  const count = counts.get(edge.id)
  const isTaken = taken.has(edge.id)
  // A transition the counts say nobody took: a path the code allows that real runs never followed.
  const isUnused = count === 0
  const onRoute = route.has(edge.id)
  const unrelated = focus !== undefined && edge.source !== focus && edge.target !== focus
  // Under the pointer, a state's own transitions are at full strength and the rest step right back.
  const isDimmed = focus === undefined ? active.size > 0 && !live && !isTaken && !onRoute : unrelated
  const canSend = tool === "simulate" && live && edge.eventJson !== undefined && enabled.has(edge.eventJson)
  // An active or selected state is marked around its outline: the line stops at the outermost mark.
  const reach = (end: "source" | "target") => {
    const state = edge[end]
    return markReach(rings[end], {
      active: active.has(state),
      selected: selected === state,
      apart: apart[end] || changes.has(state) || colors.has(state)
    })
  }
  const path = roundedPath(shorten(points, reach("source"), reach("target")))
  return (
    <g className={unrelated ? "opacity-30" : isDimmed ? dimmed : undefined}>
      {/* The casing: a canvas-coloured band under the line, so lines read where they cross. */}
      <path d={path} fill="none" stroke="var(--sc-casing)" strokeWidth={6} strokeLinejoin="round" />
      <BaseEdge
        id={id}
        path={path}
        markerEnd={`url(#sc-arrow-${isTaken || onRoute ? "active" : (change ?? "edge")})`}
        style={{
          stroke:
            isTaken || onRoute ? "var(--sc-active)" : change === undefined ? "var(--sc-edge)" : CHANGE_COLOR[change],
          strokeWidth:
            isTaken || onRoute || change !== undefined ? "calc(var(--sc-line-width) + 1px)" : "var(--sc-line-width)",
          // The way there is drawn as steps still to take.
          strokeDasharray:
            onRoute && !isTaken ? "9 6" : isUnused ? "2 5" : edge.inferred || change === "removed" ? "6 5" : undefined
        }}
      />
      {/* The event just sent, on its way to the state it entered. Still for readers who ask for less motion. */}
      {fired?.has(edge.id) && !arrived.has(fired) && (
        <circle
          key={travelOf(fired)}
          r={5}
          fill="var(--sc-active)"
          className="sc-travel"
          onAnimationEnd={() => arrived.add(fired)}
          style={{ offsetPath: `path("${path}")` }}
        />
      )}
      <EdgeLabelRenderer>
        <button
          type="button"
          disabled={!canSend}
          aria-label={[
            branchName(edge),
            count === undefined ? undefined : `taken ${count.toLocaleString()} times`,
            change === undefined ? undefined : `${change} in this change`,
            isTaken ? "on the replayed path" : undefined
          ]
            .filter(Boolean)
            .join(", ")}
          // The name stays the event; the condition it is taken under is its description.
          aria-description={edge.guard === undefined ? undefined : `when ${edge.guard}`}
          onClick={() => edge.eventJson !== undefined && send(edge.eventJson)}
          title={
            edge.guard === undefined
              ? edge.inferred
                ? "Target read from a transition function"
                : edge.eventJson
              : `when ${edge.guard}`
          }
          className={cn(
            "nodrag nopan pointer-events-auto absolute flex flex-col items-center justify-center gap-1 rounded-(--sc-event-radius) border font-semibold whitespace-nowrap",
            "bg-sc-pill text-sm",
            // Dim by colour, not opacity: the pill sits on its line and must hide it.
            isDimmed || isUnused ? "border-sc-edge/45 text-sc-pill-fg/75" : "border-sc-edge/60 text-sc-pill-fg",
            (isTaken || onRoute) && "border-sc-active text-sc-pill-fg",
            isUnused && "border-dashed",
            change === "removed" && "border-dashed line-through",
            edge.kind === "always" && "italic",
            edge.inferred && "border-dashed",
            // Sendable now: filled with the accent.
            canSend &&
              "cursor-pointer border-sc-active bg-sc-active text-sc-active-fg forced-color-adjust-none hover:brightness-110 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sc-active"
          )}
          style={{
            ...(change === undefined || canSend ? undefined : { borderColor: CHANGE_COLOR[change], borderWidth: 2 }),
            transform: `translate(${label.x}px, ${label.y}px)`,
            width: label.width,
            height: label.height,
            paddingInline: SIZE.pillPadX
          }}
        >
          <span className="flex items-center justify-center gap-1.5">
            <PillIcon edge={edge} sendable={canSend} />
            {eventName(edge)}
            {count !== undefined && (
              <span
                aria-hidden
                className="rounded-full bg-sc-node font-mono text-xs text-sc-node-fg tabular-nums"
                style={{ paddingInline: SIZE.countPadX }}
              >
                {count.toLocaleString()}
              </span>
            )}
          </span>
          {edge.guard !== undefined && (
            // Drawn by CSS: it is the button's description already, and as text it would have to be in its name too.
            <span
              aria-hidden
              data-guard={guardLabel(edge)}
              className="font-mono text-[11px] leading-none font-medium before:content-[attr(data-guard)]"
            />
          )}
        </button>
      </EdgeLabelRenderer>
    </g>
  )
}

export function ArrowMarkers() {
  // Marker units scale with the 1.5px stroke: 5 units draw a 7.5px head.
  return (
    <svg className="absolute size-0">
      <defs>
        {/* One per line colour: a marker can't reliably take its line's own stroke. */}
        {(["edge", "active", "added", "removed"] as const).map((color) => (
          <marker
            key={color}
            id={`sc-arrow-${color}`}
            viewBox="0 0 10 10"
            refX="9"
            refY="5"
            markerWidth="5"
            markerHeight="5"
            orient="auto-start-reverse"
          >
            <path d="M 0 0.5 L 10 5 L 0 9.5 z" fill={`var(--sc-${color})`} />
          </marker>
        ))}
      </defs>
    </svg>
  )
}
