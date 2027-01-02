import { Effect } from "effect"
import { useEffect, useState } from "react"
import { errorMessage } from "../lib/text"

import type { JsonObject } from "./Statechart"
import type { MachineGraph } from "@/machine/graph"

/** The machine the chart is compared with, drawn from its definition. */
export function useBaseGraph(base: JsonObject | undefined) {
  const [baseGraph, setBaseGraph] = useState<MachineGraph | undefined>()
  const [baseError, setBaseError] = useState<string | undefined>()
  useEffect(() => {
    setBaseGraph(undefined)
    setBaseError(undefined)
    if (base === undefined) return
    let cancelled = false
    // Only drawn, so any code in it is read and never run.
    void import("@/machine/in-page")
      .then(({ drawDefinition }) => Effect.runPromise(drawDefinition(JSON.stringify(base))))
      .then((before) => !cancelled && setBaseGraph(before))
      .catch((cause: unknown) => !cancelled && setBaseError(`The base attribute: ${errorMessage(cause)}`))
    return () => {
      cancelled = true
    }
  }, [base])
  return { baseGraph, baseError }
}
