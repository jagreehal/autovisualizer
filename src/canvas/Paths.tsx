/** The fewest events from where the chart opens to each state: how it is reached, or that it can't be. */
import { ArrowRightIcon, RouteIcon } from "lucide-react"
import { useState } from "react"

import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { cn } from "@/lib/utils"
import { pathsOf } from "@/machine/graph"

import { eventName } from "./geometry"
import { routeTo } from "./route"

import type { MachineGraph, StateGraphNode } from "@/machine/graph"

const leaves = (state: StateGraphNode): Array<StateGraphNode> =>
  state.children.length === 0 ? [state] : state.children.flatMap(leaves)

export interface PathsProps {
  readonly graph: MachineGraph
  /** The states the chart opens in. */
  readonly opened: ReadonlySet<string>
  /** Start over, then go to a state an event at a time. */
  readonly onWalk: (stateId: string) => void
  readonly className: string
}

/** Read from the drawn chart, so a guard may send the machine elsewhere: walking one shows where it really goes. */
export function Paths({ graph, opened, onWalk, className }: PathsProps) {
  const [open, setOpen] = useState(false)
  const { paths } = pathsOf(graph.root)
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button type="button" aria-label="Paths: how each state is reached" className={className}>
          <RouteIcon className="size-4" />
        </button>
      </PopoverTrigger>
      <PopoverContent
        side="top"
        align="start"
        aria-label="Paths"
        className="max-h-(--radix-popover-content-available-height) max-w-(--radix-popover-content-available-width) w-80 overflow-auto border-[var(--autoviz-border,var(--sc-edge))] p-2"
      >
        <p className="px-2 pt-1 pb-2 text-xs font-medium text-muted-foreground">Fewest events to each state</p>
        {/* Worked out when it is opened: a search of the chart for each state. */}
        {open && (
          <ul className="flex flex-col">
            {leaves(graph.root).map((state) => {
              const route = opened.has(state.id) ? [] : routeTo(graph, opened, state.id)
              const name = paths.get(state.id) ?? state.id
              const way =
                route === undefined ? (
                  "No way here"
                ) : route.length === 0 ? (
                  "Starts here"
                ) : (
                  <span className="flex flex-wrap items-center gap-1 font-mono">
                    {route.map((edge, index) => (
                      <span key={edge.id} className="flex items-center gap-1">
                        {index > 0 && <ArrowRightIcon aria-label="then" className="size-3" />}
                        <span className={cn(edge.eventJson === undefined && "italic")}>{eventName(edge)}</span>
                      </span>
                    ))}
                  </span>
                )
              const row = "flex w-full flex-col gap-1 rounded-md px-2 py-1.5 text-left wrap-anywhere"
              const text = (
                <>
                  <span className="text-sm font-semibold">{name}</span>
                  <span className="text-xs text-muted-foreground">{way}</span>
                </>
              )
              return (
                <li key={state.id}>
                  {route === undefined || route.length === 0 ? (
                    <div className={row}>{text}</div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        setOpen(false)
                        onWalk(state.id)
                      }}
                      className={cn(
                        row,
                        "hover:bg-accent focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-sc-active"
                      )}
                    >
                      {text}
                    </button>
                  )}
                </li>
              )
            })}
          </ul>
        )}
      </PopoverContent>
    </Popover>
  )
}
