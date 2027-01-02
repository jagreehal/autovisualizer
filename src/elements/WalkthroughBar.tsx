import { ChevronLeftIcon, ChevronRightIcon, PauseIcon, PlayIcon } from "lucide-react"

import { eventOf } from "./steps"

import type { Say } from "./labels"
import type { WalkthroughStep } from "./Statechart"

const walkButton =
  "flex size-8 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-[color,background-color,scale] duration-150 ease-out hover:bg-accent hover:text-foreground active:scale-[0.97] disabled:pointer-events-none disabled:opacity-40"

interface WalkthroughBarProps {
  readonly steps: ReadonlyArray<WalkthroughStep>
  /** How many steps have been taken: 0 before the first. */
  readonly step: number
  readonly playing: boolean
  readonly say: Say
  readonly onStep: (step: number) => void
  readonly onPlay: () => void
}

/** The controls under a chart with a walkthrough, and the step it shows. */
export function WalkthroughBar({ steps, step, playing, say, onStep, onPlay }: WalkthroughBarProps) {
  const current = steps[step - 1]
  return (
    <div
      part="walkthrough"
      role="group"
      aria-label={say("walkthrough")}
      className="relative flex min-h-12 shrink-0 items-center gap-1 border-t border-[var(--autoviz-border,var(--sc-edge))] bg-background px-2 py-1.5 text-sm"
    >
      {/* How far through the walkthrough the chart is. */}
      <span
        aria-hidden
        className="absolute inset-x-0 -top-px h-0.5 origin-left bg-sc-active transition-transform duration-300 ease-out motion-reduce:transition-none"
        style={{ transform: `scaleX(${step / steps.length})` }}
      />
      <button
        type="button"
        aria-label={say("previous")}
        disabled={step === 0}
        onClick={() => onStep(step - 1)}
        className={walkButton}
      >
        <ChevronLeftIcon className="size-4" />
      </button>
      <button type="button" aria-label={say(playing ? "pause" : "play")} onClick={onPlay} className={walkButton}>
        {playing ? <PauseIcon className="size-4" /> : <PlayIcon className="size-4" />}
      </button>
      <button
        type="button"
        aria-label={say("next")}
        disabled={step >= steps.length}
        onClick={() => onStep(step + 1)}
        className={walkButton}
      >
        <ChevronRightIcon className="size-4" />
      </button>
      <span className="ml-2 shrink-0 font-mono text-xs text-muted-foreground tabular-nums">
        {step}/{steps.length}
      </span>
      <p
        aria-live="polite"
        title={current === undefined ? undefined : `${eventOf(current).type}${current.note ? `: ${current.note}` : ""}`}
        className="ml-3 line-clamp-2 min-w-0"
      >
        {current === undefined ? (
          <span className="text-muted-foreground">{say("start")}</span>
        ) : (
          <>
            <span className="font-semibold">{eventOf(current).type}</span>
            {current.note && <span className="text-muted-foreground">: {current.note}</span>}
          </>
        )}
      </p>
    </div>
  )
}
