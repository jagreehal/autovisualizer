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
  SELECTED,
  figureOf,
  markReach,
  outlineInset,
  outlinePath,
  ringReach,
  tagColor,
  tintOutline
} from "./figure"
import { finalTone } from "./final-tone"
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
  // Near the top of a box; a quarter of the way down a shape, where its left side faces the arrow.
  const y = figure === undefined ? 8 : height / 4
  const inset = outlineInset(figure, "left", y, width, height)
  const reach = markReach(ringReach(figure, "left", y, width, height), mark)
  // Clear of the mark, it moves out while that keeps the dot inside the parent, then the arrow shortens.
  const shift = Math.min(reach, inset)
  const tip = 26 - (reach - shift)
  // A box places its content inside its border.
  const border = figure === undefined ? "var(--state-border, var(--sc-line-width))" : "0px"
  return (
    <svg
      aria-label="initial state"
      className="absolute overflow-visible text-sc-edge"
      style={{ left: `calc(${inset - shift - 26}px - ${border})`, top: y - 5 }}
      width="28"
      height="10"
      viewBox="0 0 28 10"
    >
      <circle cx="5" cy="5" r="4" fill="currentColor" />
      <path d={`M5 5 H${tip - 6}`} fill="none" stroke="currentColor" strokeWidth="2" />
      <path d={`M${tip - 7} 0.5 L${tip} 5 L${tip - 7} 9.5 z`} fill="currentColor" />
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
  isUnreachable: boolean,
  color: string | undefined,
  finalKind: FinalTone | undefined,
  isActive: boolean
): Paint {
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
            fill: isActive ? "var(--sc-active-fill)" : "var(--sc-node)",
            stroke: isActive ? "var(--sc-active)" : "var(--sc-node-border)",
            fg: "var(--sc-node-fg)"
          }
  return {
    fill: `var(--sc-figure-fill, ${base.fill})`,
    stroke: `var(--sc-figure, ${base.stroke})`,
    fg: `var(--sc-figure-fg, ${base.fg})`
  }
}

/** How far off a state its dashed selection line stands: clear of the active ring, if it has one. */
const selectedGap = (active: boolean) => (active ? SELECTED.ringedGap : SELECTED.gap)

interface FigureOutlineProps {
  readonly figure: Figure
  readonly width: number
  readonly height: number
  readonly paint: Paint
  readonly dashed: boolean
  readonly active: boolean
  /** The outline has a colour of its own, whatever the theme. */
  readonly ownColor: boolean
  readonly selected: boolean
}

/** Drawn behind the state's content and never clipped, so badges, markers and rings stay visible. */
function FigureOutline({ figure, width, height, paint, dashed, active, ownColor, selected }: FigureOutlineProps) {
  const outline = outlinePath(figure, 0, 0, width, height)
  return (
    <svg aria-hidden className="pointer-events-none absolute inset-0 -z-10 size-full overflow-visible">
      {/* Marks are strokes of the outline itself with the state drawn on top: the same distance off every side. */}
      <g fill="none" strokeLinejoin="round">
        {selected && (
          <>
            <path
              d={outline}
              stroke="var(--sc-node-fg)"
              strokeOpacity={0.5}
              strokeWidth={2 * (selectedGap(active) + SELECTED.width)}
              strokeDasharray="6 4"
            />
            <path d={outline} stroke="var(--sc-canvas)" strokeWidth={2 * selectedGap(active)} />
          </>
        )}
        {active && (
          <>
            {/* A colour the theme gives the shape sets --sc-figure-ring and --sc-figure-gap: see styles.css. */}
            <path
              d={outline}
              stroke={ownColor ? "var(--sc-active)" : "var(--sc-figure-ring, transparent)"}
              strokeWidth={2 * RING.reach}
            />
            <path d={outline} stroke="var(--sc-active)" strokeWidth={2 * RING.width} />
            <path
              d={outline}
              stroke={ownColor ? "var(--sc-canvas)" : "var(--sc-figure-gap, transparent)"}
              strokeWidth={2 * RING.gap}
            />
          </>
        )}
      </g>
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

export function StateNodeView({ data, width = 0, height = 0 }: NodeProps<StateFlowNode>) {
  const { state, machineId, isRoot, isInitial, isRegion, isUnreachable, hasUnresolved } = data
  const { active, selected, changes, colors, canGoTo, cursor } = use(CanvasContext)
  const change = changes.get(state.id)
  // A diff's marks win over the page's colours, and those over the state's own `color:` tag.
  const color = change === undefined ? (colors.get(state.id) ?? tagColor(state.tags)) : CHANGE_COLOR[change]
  const isActive = active.has(state.id)
  const isDimmed = active.size > 0 && !isActive
  const isSelected = selected === state.id
  const isParent = state.children.length > 0
  const figure = isParent ? undefined : figureOf(state.tags)
  const ownColor = isUnreachable || color !== undefined || state.kind === "final"
  const decorations = (
    <>
      <Handle type="target" position={Position.Left} className="!invisible" />
      <Handle type="source" position={Position.Right} className="!invisible" />
      {isInitial && (
        <InitialMarker
          figure={figure}
          width={width}
          height={height}
          mark={{ active: !isParent && isActive, selected: !isParent && isSelected, apart: ownColor }}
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
    </>
  )
  const chips = chipsOf(state)
  // One state takes Tab; the arrow keys move between the rest.
  const reach = { tabIndex: cursor === state.id ? 0 : -1, "data-state": state.id } as const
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
            <span className="truncate text-base font-semibold tracking-tight">{state.key}</span>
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
  const paint = figurePaint(isUnreachable, color, finalKind, isActive)
  const tone = isUnreachable
    ? "border-sc-warn-border bg-sc-warn-fill text-sc-warn-fg"
    : color !== undefined
      ? "border-2 [--state-border:2px]"
      : finalKind === "errorFinal"
        ? "border-sc-error-final-border bg-sc-error-final-fill text-sc-error-final-fg"
        : finalKind === "final"
          ? "border-sc-final-border bg-sc-final-fill text-sc-final-fg"
          : isActive
            ? "border-sc-active bg-sc-active-fill text-sc-node-fg"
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
            ownColor ? "outline-3 outline-offset-[1.5px]" : "outline-4 -outline-offset-1"
          )}
        />
      )}
      <div
        role="group"
        {...reach}
        aria-label={state.key}
        aria-current={isActive || undefined}
        aria-description={change === undefined ? undefined : `${change} in this change`}
        data-figure={figure}
        className={cn(
          "relative flex h-full w-full flex-col justify-center gap-1",
          figure === undefined
            ? ["rounded-(--sc-radius) border-(length:--sc-line-width)", tone, change === "removed" && "border-dashed"]
            : "isolate items-center text-center",
          change === "removed" && "opacity-85",
          isDimmed && dimmed,
          // A click walks the simulation here.
          canGoTo === state.id && "cursor-pointer",
          focus,
          canGoTo === state.id &&
            figure === undefined &&
            "outline-2 outline-offset-2 outline-sc-active/60 outline-dashed",
          figure === undefined && inspected
        )}
        style={
          figure === undefined
            ? {
                paddingInline: SIZE.leafPadX,
                ...(color === undefined || isUnreachable ? undefined : tint(color))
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
            ownColor={ownColor}
            selected={isSelected}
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
