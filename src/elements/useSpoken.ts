import { useEffect, useRef, useState } from "react"

import { activeLeaves } from "./describe"
import { pathsOf } from "../machine/graph"

import type { Say } from "./labels"
import type { MachineGraph } from "@/machine/graph"
import type { SimView } from "@/machine/simulate"

/**
 * What a screen reader hears when the machine moves by a click or `send()`. With a walkthrough, its own line under the
 * chart `announces` each step instead, and the state a chart opens in is in its description.
 */
export function useSpoken(graph: MachineGraph | undefined, sim: SimView | undefined, say: Say, announces: boolean) {
  const [spoken, setSpoken] = useState("")
  const spokenFor = useRef<SimView | undefined>(undefined)
  useEffect(() => {
    if (graph === undefined || sim === undefined) return
    const first = spokenFor.current === undefined
    spokenFor.current = sim
    if (first || !announces) return
    const { paths } = pathsOf(graph.root)
    const names = activeLeaves(graph.root, sim.active).map((state) => paths.get(state.id) ?? graph.id)
    setSpoken(say(sim.handled ? "moved" : "stayed", names.join(", ")))
  }, [graph, sim, say, announces])
  return spoken
}
