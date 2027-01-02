import { useEffect, useRef, useState } from "react"

import { attach, hostOf } from "./host"
import { stateOf } from "./web-tools"

import type { ChartError, ChartState } from "./Statechart"
import type { MachineGraph } from "@/machine/graph"
import type { SimView } from "@/machine/simulate"
import type { RefObject } from "react"

interface Status {
  readonly graph: MachineGraph | undefined
  readonly sim: SimView | undefined
  readonly failure: string | undefined
  /** The chart of it is on the page, with the machine it is compared with, if any. */
  readonly shown: boolean
}

interface Listeners {
  readonly onChartReady: ((state: ChartState) => void) | undefined
  readonly onChartChange: ((state: ChartState) => void) | undefined
  readonly onChartError: ((error: ChartError) => void) | undefined
}

/**
 * Tells the page when the chart is drawn, moves or fails, and keeps `data-chart` on the element saying which it is
 * now, for a page's CSS and for `whenReady()`. `loads` counts the loads that have ended.
 */
export function useStatus(
  anchor: RefObject<HTMLElement | null>,
  { graph, sim, failure, shown }: Status,
  listeners: Listeners,
  /** The machine last loaded: undefined while another is on its way. */
  loaded: RefObject<MachineGraph | undefined>,
  loads: number
) {
  // In a ref, so a new function from the page tells it nothing twice.
  const tell = useRef(listeners)
  tell.current = listeners
  const readyFor = useRef<MachineGraph | undefined>(undefined)
  const toldOf = useRef<SimView | undefined>(undefined)
  useEffect(() => {
    const element = hostOf(anchor.current)
    if (element === null) return
    const ready = graph !== undefined && loaded.current === graph && sim !== undefined && shown
    element.dataset["chart"] = failure !== undefined ? "error" : ready ? "ready" : "loading"
    Object.assign(element, { chartError: failure })
    // Nothing is returned from here: what a page's handler returns is not this effect's cleanup.
    if (failure !== undefined) tell.current.onChartError?.({ message: failure })
    else if (!ready) return
    else if (readyFor.current === graph) {
      // A new base is another comparison, not a move.
      if (toldOf.current !== sim) tell.current.onChartChange?.(stateOf(graph, sim))
      toldOf.current = sim
    } else {
      readyFor.current = graph
      toldOf.current = sim
      tell.current.onChartReady?.(stateOf(graph, sim))
    }
  }, [anchor, graph, sim, failure, shown, loaded, loads])

  // `element.settled()`: once what the page has just set on the element has reached the chart. React takes updates in
  // order, so by the time this one is through, so are they, and `data-chart` says where the chart is with them.
  const settling = useRef<Array<() => void>>([])
  const [asked, setAsked] = useState(0)
  useEffect(() => {
    for (const done of settling.current.splice(0)) done()
  }, [asked])
  useEffect(() => {
    const settled = () =>
      new Promise<void>((resolve) => {
        settling.current.push(resolve)
        setAsked((count) => count + 1)
      })
    return attach(hostOf(anchor.current), { settled })
  }, [anchor])
}
