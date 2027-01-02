import { createContext } from "react"

import type { Change } from "./diff"
import type { DetailValues } from "./Details"

export type Tool = "select" | "simulate"

export interface Simulation {
  /** Active state ids; empty when no simulation is running. */
  readonly active: ReadonlySet<string>
  /** JSON of every event the active states accept right now. */
  readonly enabled: ReadonlySet<string>
  readonly send: (eventJson: string) => void
  /** Ids of the edges the last event took: a dot travels each one. A new set for each event. */
  readonly fired?: ReadonlySet<string>
}

interface CanvasState extends Simulation {
  readonly tool: Tool
  readonly selected: string | undefined
  /** How often each edge was taken, by edge id, when the page passed counts. */
  readonly counts: ReadonlyMap<string, number>
  /** Edges the replayed events took, drawn as the path so far. */
  readonly taken: ReadonlySet<string>
  /** A diff's added and removed states and edges, by id. */
  readonly changes: ReadonlyMap<string, Change>
  /** A CSS colour the page gave a state, by state id. */
  readonly colors: ReadonlyMap<string, string>
  /** What the page tells readers about a state, by state id. */
  readonly details: ReadonlyMap<string, DetailValues>
  /** The state whose details are open, and which side of it they go. */
  readonly reading: {
    readonly id: string | undefined
    readonly side: "right" | "bottom"
    readonly hold: (id: string | undefined) => void
    readonly close: () => void
  }
  /** Edges of the way to the state the pointer is over, or the one the simulation is walking to. */
  readonly route: ReadonlySet<string>
  /** The state a click would walk the simulation to. */
  readonly canGoTo: string | undefined
  /** The inspected state under the pointer: its transitions stand out from the rest. */
  readonly focus: string | undefined
  /** The state Tab lands on. */
  readonly cursor: string | undefined
}

export const CanvasContext = createContext<CanvasState>({
  active: new Set(),
  enabled: new Set(),
  send: () => {},
  tool: "simulate",
  selected: undefined,
  counts: new Map(),
  taken: new Set(),
  changes: new Map(),
  colors: new Map(),
  details: new Map(),
  reading: { id: undefined, side: "right", hold: () => {}, close: () => {} },
  route: new Set(),
  canGoTo: undefined,
  focus: undefined,
  cursor: undefined
})

export const CHANGE_COLOR = { added: "var(--sc-added)", removed: "var(--sc-removed)" } satisfies Record<Change, string>

/** While a simulation runs, what the active states can't reach steps back. */
export const dimmed = "opacity-(--sc-dim-opacity)"
