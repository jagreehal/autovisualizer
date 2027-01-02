/** The height a copied embed is given. Apart from embed.ts, since a layout needs a browser to measure text in. */
import { useEffect, useState } from "react"

import { EMBED_INSET, MAX_FIT, roomier } from "@/canvas/geometry"
import { layout } from "@/canvas/layout"
import { MAX_HEIGHT, fitHeight } from "@/elements/host"

import type { Laidout } from "@/canvas/layout"
import type { MachineGraph } from "@/machine/graph"

/** The width of a docs page's text, which a copied embed's height is worked out for. */
const COLUMN = 720

/** How tall `graph` is in a docs page, drawn the way round an embed would pick. */
async function embedHeight(graph: MachineGraph): Promise<number> {
  const sizeOf = ({ nodes: [root] }: Laidout) => ({ width: root?.width ?? 1, height: root?.height ?? 1 })
  const right = sizeOf(await layout(graph, "RIGHT", false))
  const down = sizeOf(await layout(graph, "DOWN", false))
  const way = roomier(right, down, { width: COLUMN, height: MAX_HEIGHT }, EMBED_INSET, MAX_FIT)
  return Math.round(fitHeight(way === "DOWN" ? down : right, COLUMN, undefined))
}

/** The height to copy `graph`'s embed with, once measured. Ready before the click, in which Safari has to copy. */
export function useEmbedHeight(graph: MachineGraph | undefined): number | undefined {
  const [measured, setMeasured] = useState<{ readonly graph: MachineGraph; readonly height: number }>()
  useEffect(() => {
    let current = true
    if (graph !== undefined)
      void embedHeight(graph)
        // The chart reports a layout that fails. Its embed gets the height a tag starts with.
        .catch(() => 480)
        .then((height) => current && setMeasured({ graph, height }))
    return () => {
      current = false
    }
  }, [graph])
  return measured?.graph === graph ? measured?.height : undefined
}
