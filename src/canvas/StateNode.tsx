import { Handle, Position } from "@xyflow/react"
import {
  CircleDotIcon,
  CircleHelpIcon,
  CircleXIcon,
  LogInIcon,
  LogOutIcon,
  TriangleAlertIcon,
  WorkflowIcon
} from "lucide-react"
import { use } from "react"

import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { cn } from "@/lib/utils"

import {
  RING,
  FIGURE_LINE,
  SELECTED,
  figureOf,
  markReach,
  outlinePath,
  startArrow,
  tagColor,
  tintOutline
} from "./figure"
import { finalTone } from "./final-tone"
import { StateDetails, detailsInWords } from "./Details"
import { chipLabel, chipsOf } from "./geometry"
import { SIZE } from "./layout"
import { CHANGE_COLOR, CanvasContext, dimmed } from "./canvas-context"

import type { Figure } from "./figure"
import type { FinalTone } from "./final-tone"

import type { Chip } from "./geometry"
import type { StateFlowNode } from "./layout"
import type { NodeProps } from "@xyflow/react"

/** A state drawn in `color`: a wash of it for the fill, and the colour for the outline. A diff's colours are the chart's own. */
const tint = (color: string) => ({
  backgroundColor: `color-mix(in oklab, ${color} 18%, var(--sc-canvas))`,
  borderColor: Object.values(CHANGE_COLOR).includes(color) ? color : tintOutline(color),
  color: "var(--sc-node-fg)"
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
            "absolute -top-3 -right-3 z-10 flex size-5 items-center justify-center rounded-full text-sc-canvas ring-2 ring-sc-canvas",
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
  /** What is drawn around the state, as `markReach` takes it. */
  readonly mark: Parameters<typeof markReach>[1]
}

/** The dot-and-arrow that marks a parent's initial state: its tip on the state's outline, or on the mark around it. */
function InitialMarker({ figure, width, height, mark }: InitialMarkerProps) {
  const { x, y, length } = startArrow(figure, { width, height }, (ring) => markReach(ring, mark))
  // A box places its content inside its border.
  const border = figure === undefined ? "var(--sc-line-width)" : "0px"
  return (
    <svg
      aria-label="initial state"
      className="absolute overflow-visible text-sc-edge"
      style={{ left: `calc(${x}px - ${border})`, top: y - 5 }}
      width="28"
      height="10"
      viewBox="0 0 28 10"
    >
      <circle cx="5" cy="5" r="4" fill="currentColor" />
      <path d={`M5 5 H${length - 6}`} fill="none" stroke="currentColor" strokeWidth="2" />
      <path d={`M${length - 7} 0.5 L${length} 5 L${length - 7} 9.5 z`} fill="currentColor" />
    </svg>
  )
}

const CHIP_ICON = { entry: LogInIcon, invoke: WorkflowIcon, exit: LogOutIcon } as const

function Chips({ chips }: { readonly chips: ReadonlyArray<Chip> }) {
  if (chips.length === 0) return null
  return (
    <div className="flex flex-col items-start gap-1.5">
      {chips.map((chip) => {
        const Icon = CHIP_ICON[chip.kind]
        return (
          <span
            key={chipLabel(chip)}
            className="flex h-6 items-center gap-1.5 rounded-(--sc-event-radius) border border-sc-node-border/40 bg-sc-canvas/70 px-2 font-mono text-xs whitespace-nowrap text-sc-canvas-fg/85"
          >
            <Icon className="size-3.5" />
            <span className="font-normal">{chip.kind}</span> <span className="font-semibold">{chip.text}</span>
          </span>
        )
      })}
    </div>
  )
}

const tag =
  "shrink-0 rounded-[4px] bg-sc-canvas px-1.5 py-0.5 text-[11px] font-semibold tracking-wide text-sc-canvas-fg/70 uppercase"

interface Paint {
  readonly fill: string
  readonly stroke: string
  readonly fg: string
}

/** A shaped state's colours as CSS values: its outline is an SVG path, not a border. */
function figurePaint(
  /** The outline of a state nothing reaches; undefined when something does. */
  warnBorder: string | undefined,
  color: string | undefined,
  finalKind: FinalTone | undefined,
  isActive: boolean
): Paint {
  if (warnBorder !== undefined) return { fill: "var(--sc-warn-fill)", stroke: warnBorder, fg: "var(--sc-warn-fg)" }
  if (color !== undefined) {
    const { backgroundColor, borderColor, color: fg } = tint(color)
    return { fill: backgroundColor, stroke: borderColor, fg }
  }
  // Below the state's own colours, the theme's `--autoviz-shape-<name>` (see styles.css) wins.
  const base =
    finalKind === "errorFinal"
      ? { fill: "var(--sc-error-final-fill)", border: "var(--sc-error-final-border)", fg: "var(--sc-error-final-fg)" }
      : finalKind === "final"
        ? { fill: "var(--sc-final-fill)", border: "var(--sc-final-border)", fg: "var(--sc-final-fg)" }
        : {
            fill: isActive ? "var(--sc-active-fill)" : "var(--sc-node)",
            border: "var(--sc-node-border)",
            fg: "var(--sc-node-fg)"
          }
  return {
    fill: `var(--sc-figure-fill, ${base.fill})`,
    stroke: isActive ? "var(--sc-active)" : `var(--sc-figure, ${base.border})`,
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
  /** The outline keeps its own colour when active. */
  readonly apart: boolean
  /** A dashed line around the state, `gap` px off it. */
  readonly around: { readonly stroke: string; readonly gap: number } | undefined
}

/** Drawn behind the state's content and never clipped, so badges, markers and rings stay visible. */
function FigureOutline({ figure, width, height, paint, dashed, active, apart, around }: FigureOutlineProps) {
  const outline = outlinePath(figure, 0, 0, width, height)
  return (
    <svg aria-hidden className="pointer-events-none absolute inset-0 -z-10 size-full overflow-visible">
      {/* Marks are strokes of the outline itself with the state drawn on top: the same distance off every side. */}
      <g fill="none" strokeLinejoin="round">
        {around !== undefined && (
          <>
            <path
              d={outline}
              stroke={around.stroke}
              strokeWidth={2 * (around.gap + SELECTED.width)}
              strokeDasharray="6 4"
            />
            <path d={outline} stroke="var(--sc-canvas)" strokeWidth={2 * around.gap} />
          </>
        )}
        {active && <path d={outline} stroke="var(--sc-active)" strokeWidth={2 * (apart ? RING.reach : RING.width)} />}
        {active && apart && <path d={outline} stroke="var(--sc-canvas)" strokeWidth={2 * RING.gap} />}
      </g>
      <path
        d={outlinePath(figure, 1, 1, width - 2, height - 2)}
        fill={paint.fill}
        stroke={paint.stroke}
        style={{ strokeWidth: `min(var(--sc-line-width), ${FIGURE_LINE}px)` }}
        strokeDasharray={dashed ? "6 4" : undefined}
      />
    </svg>
  )
}

export function StateNodeView({ data, width = 0, height = 0 }: NodeProps<StateFlowNode>) {
  const { state, machineId, isRoot, isInitial, isRegion, isUnreachable, hasUnresolved } = data
  const { active, selected, changes, colors, details, reading, canGoTo, cursor } = use(CanvasContext)
  const change = changes.get(state.id)
  // A diff's marks win over the page's colours, and those over the state's own `color:` tag.
  const color = change === undefined ? (colors.get(state.id) ?? tagColor(state.tags)) : CHANGE_COLOR[change]
  const isActive = active.has(state.id)
  const isDimmed = active.size > 0 && !isActive
  const isSelected = selected === state.id
  const isParent = state.children.length > 0
  const figure = isParent ? undefined : figureOf(state.tags)
  const apart = isUnreachable || color !== undefined
  const about = isRoot ? undefined : details.get(state.id)
  const decorations = (
    <>
      <Handle type="target" position={Position.Left} className="!invisible" />
      <Handle type="source" position={Position.Right} className="!invisible" />
      {isInitial && (
        <InitialMarker
          figure={figure}
          width={width}
          height={height}
          mark={{ active: !isParent && isActive, selected: !isParent && isSelected, apart }}
        />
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
      {about !== undefined && (
        <StateDetails
          name={state.key}
          details={about}
          open={reading.id === state.id}
          side={reading.side}
          onFocused={(inside) => reading.hold(inside ? state.id : undefined)}
          onClose={reading.close}
        />
      )}
    </>
  )
  const described =
    [change === undefined ? undefined : `${change} in this change`, about && detailsInWords(about)]
      .filter(Boolean)
      .join(". ") || undefined
  const chips = chipsOf(state)
  // One state takes Tab; the arrow keys move between the rest.
  const reach = { tabIndex: cursor === state.id ? 0 : -1, "data-state-id": state.id } as const
  const ringed = isActive && !isParent
  const focus = cn(
    "focus-visible:outline-3 focus-visible:outline-sc-node-fg focus-visible:outline-solid",
    ringed ? "focus-visible:outline-offset-6" : "focus-visible:outline-offset-4"
  )
  // Inspecting is a quieter mark than being active: a dashed line, outside an active state's ring.
  const inspected =
    isSelected && cn("outline-2 outline-dashed outline-sc-node-fg/50", ringed ? "outline-offset-6" : "outline-offset-2")

  if (isParent) {
    return (
      <div
        role="group"
        {...(isRoot ? undefined : reach)}
        aria-label={state.key || machineId}
        aria-current={isActive || undefined}
        aria-description={described}
        className={cn(
          "relative h-full w-full rounded-(--sc-group-radius)",
          isRoot ? "bg-transparent" : "border-(length:--sc-line-width) border-sc-parent-border bg-sc-parent",
          isRegion && "border-dashed",
          change === "removed" && "border-dashed opacity-85",
          focus,
          inspected
        )}
        style={color === undefined || isRoot ? undefined : { borderColor: color }}
      >
        {decorations}
        {!isRoot && (
          <div
            // Clear unless the page's theme fills it.
            className={cn(
              "pointer-events-auto flex items-center gap-2 rounded-t-[calc(var(--sc-group-radius)-2px)] bg-sc-parent-header px-3.5 text-sc-canvas-fg",
              isDimmed && dimmed
            )}
            style={{ height: SIZE.headerHeight }}
          >
            <span
              className={cn("truncate text-base font-semibold tracking-tight", change === "removed" && "line-through")}
            >
              {state.key}
            </span>
            {state.kind === "parallel" && <span className={tag}>parallel</span>}
          </div>
        )}
        {chips.length > 0 && (
          <div className={cn("px-3 pt-2", isDimmed && !isRoot && dimmed)}>
            <Chips chips={chips} />
          </div>
        )}
      </div>
    )
  }

  const finalKind = state.kind === "final" ? finalTone(state.tags) : undefined
  const lines = data.lines ?? []
  // Added, and nothing reaches it: the fill warns, and the outline says it is new.
  const warnBorder = isUnreachable ? (change === undefined ? "var(--sc-warn-border)" : CHANGE_COLOR[change]) : undefined
  // A name on its own sits in the middle; with more under it, they share a left edge.
  const bare = chips.length === 0 && lines.length === 0
  const canGo = canGoTo === state.id
  const paint = figurePaint(warnBorder, color, finalKind, isActive)
  const tone = isUnreachable
    ? "bg-sc-warn-fill text-sc-warn-fg"
    : finalKind === "errorFinal"
      ? "border-sc-error-final-border bg-sc-error-final-fill text-sc-error-final-fg"
      : finalKind === "final"
        ? "border-sc-final-border bg-sc-final-fill text-sc-final-fg"
        : isActive
          ? "bg-sc-active-fill text-sc-node-fg"
          : "border-sc-node-border bg-sc-node text-sc-node-fg"
  return (
    <>
      {/* The active mark around a box, set out as RING in figure.ts. Outside the state, whose own outline is for focus. */}
      {isActive && figure === undefined && (
        <span
          aria-hidden
          data-ring
          className={cn(
            "pointer-events-none absolute inset-0 rounded-(--sc-radius) outline-sc-active outline-solid",
            // 1px under the state's own border, or clear of one with a colour of its own.
            apart ? "outline-3 outline-offset-[1.5px]" : "outline-4 -outline-offset-1"
          )}
        />
      )}
      <div
        role="group"
        {...reach}
        aria-label={state.key}
        aria-current={isActive || undefined}
        aria-description={described}
        data-figure={figure}
        className={cn(
          "relative flex h-full w-full flex-col justify-center gap-1",
          figure === undefined
            ? [
                "rounded-(--sc-radius) border-(length:--sc-line-width)",
                color === undefined || isUnreachable ? tone : undefined,
                isActive && !apart && "border-sc-active",
                bare && "items-center",
                change === "removed" && "border-dashed"
              ]
            : "isolate items-center text-center",
          change === "removed" && "opacity-85",
          isDimmed && dimmed,
          // A click walks the simulation here.
          canGo && "cursor-pointer",
          focus,
          canGo && figure === undefined && "outline-2 outline-offset-2 outline-sc-active/60 outline-dashed",
          figure === undefined && inspected
        )}
        style={
          figure === undefined
            ? {
                paddingInline: SIZE.leafPadX,
                ...(isUnreachable ? { borderColor: warnBorder } : color === undefined ? undefined : tint(color))
              }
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
            apart={apart}
            around={
              isSelected
                ? {
                    stroke: "color-mix(in oklab, var(--sc-node-fg) 50%, transparent)",
                    gap: isActive ? SELECTED.ringedGap : SELECTED.gap
                  }
                : canGo
                  ? { stroke: "color-mix(in oklab, var(--sc-active) 60%, transparent)", gap: SELECTED.gap }
                  : undefined
            }
          />
        )}
        {decorations}
        <div className="flex items-center gap-2" style={{ height: chips.length > 0 ? 30 : undefined }}>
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
          <p className="text-[13px] font-normal opacity-90" style={{ lineHeight: `${SIZE.descriptionLine}px` }}>
            {lines.map((line, i) => (
              <span key={i} className="block whitespace-nowrap">
                {line}
              </span>
            ))}
          </p>
        )}
        <Chips chips={chips} />
      </div>
    </>
  )
}
