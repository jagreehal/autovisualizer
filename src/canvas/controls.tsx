import { useReactFlow, useStore } from "@xyflow/react"
import { ExpandIcon, MaximizeIcon, ShrinkIcon } from "lucide-react"
import { useEffect, useRef, useState } from "react"

import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { cn } from "@/lib/utils"

import { fullscreenTarget, moving } from "./EmbedView"
import { EMBED_INSET, MAX_FIT } from "./geometry"

// The edge of each control is the colour of the chart's lines, so it holds 3:1 against the canvas in any theme,
// unless the page gives the controls a border of its own.
export const chrome =
  "flex items-center rounded-lg border border-[var(--autoviz-border,var(--sc-edge))] bg-background/95 shadow-(--sc-shadow) backdrop-blur"
export const iconButton =
  "flex size-8 items-center justify-center rounded-md text-muted-foreground transition-[color,background-color,scale] duration-150 ease-out hover:bg-accent hover:text-foreground active:scale-[0.97]"

export const FIT = {
  padding: { x: `${EMBED_INSET.x}px`, top: `${EMBED_INSET.top}px`, bottom: `${EMBED_INSET.bottom}px` },
  maxZoom: MAX_FIT
} as const

/** A control whose icon alone may not say enough. */
export function Control({ label, children, ...button }: { readonly label: string } & React.ComponentProps<"button">) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          type="button"
          aria-label={label}
          className={cn(
            iconButton,
            "aria-pressed:bg-sc-active-fill aria-pressed:text-sc-active disabled:pointer-events-none disabled:opacity-40"
          )}
          {...button}
        >
          {children}
        </button>
      </TooltipTrigger>
      <TooltipContent side="top">{label}</TooltipContent>
    </Tooltip>
  )
}

export function ZoomControls() {
  const flow = useReactFlow()
  const zoom = useStore((store) => store.transform[2])
  return (
    <>
      <button
        type="button"
        // Starts with what the button shows, so a voice-control user can say what they see.
        aria-label={`${Math.round(zoom * 100)}%: reset zoom to 100%`}
        className="h-8 min-w-12 rounded-md px-1.5 text-xs font-medium tabular-nums hover:bg-accent @max-md:hidden"
        onClick={() => void flow.zoomTo(1, { duration: moving(200) })}
      >
        {Math.round(zoom * 100)}%
      </button>
      <Control label="Fit to screen" onClick={() => void flow.fitView({ ...FIT, duration: moving(250) })}>
        <MaximizeIcon className="size-4" />
      </Control>
    </>
  )
}

/** Shows the embed full screen. EmbedView refits the chart when the element grows or shrinks back. */
export function FullscreenToggle() {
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
      className={iconButton}
      onClick={(event) =>
        void (full ? document.exitFullscreen() : fullscreenTarget(event.currentTarget)?.requestFullscreen())
      }
    >
      {full ? <ShrinkIcon className="size-4" /> : <ExpandIcon className="size-4" />}
    </button>
  )
}

export const divider = <span aria-hidden className="mx-0.5 h-5 w-px bg-border" />
