import { useReactFlow, useStore, useStoreApi } from "@xyflow/react"
import { useEffect, useRef } from "react"

import { EMBED_INSET, MAX_FIT, ZOOM, openingView, openingZoom, roomIn } from "./geometry"
import { flowId } from "./layout"

import type { ChartSize } from "./geometry"
import type { StateFlowNode } from "./layout"

/** The <auto-visualizer> element, step controls included: the shadow root's host sits inside it. */
export function fullscreenTarget(inside: HTMLElement) {
  const root = inside.getRootNode()
  return root instanceof ShadowRoot ? root.host.parentElement : inside.closest(".react-flow")
}

/** How long the view takes to move: no time for a reader who asks for less motion. */
export const moving = (ms: number) => (matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : ms)

interface EmbedViewProps {
  /** The machine's own node: the whole chart. */
  readonly root: StateFlowNode
  readonly size: ChartSize
  readonly active: ReadonlySet<string>
}

/** Opens an embed at its `size`, again when its box or chart changes size, and pans to the states a move enters. */
export function EmbedView({ root, size, active }: EmbedViewProps) {
  const flow = useReactFlow<StateFlowNode>()
  const store = useStoreApi()
  const domNode = useStore((state) => state.domNode)
  const areaWidth = useStore((state) => state.width)
  const areaHeight = useStore((state) => state.height)
  const { x, y } = root.position
  const { width = 1, height = 1 } = root

  useEffect(() => {
    if (areaWidth === 0 || domNode === null) return
    // Full screen shows the whole chart, whatever its size on the page.
    const full = document.fullscreenElement !== null && document.fullscreenElement === fullscreenTarget(domNode)
    const chart = { x, y, width, height }
    const area = { width: areaWidth, height: areaHeight }
    const zoom = openingZoom(chart, area, EMBED_INSET, MAX_FIT, full ? "fit" : size)
    // Pinches and the fit button can zoom out to the whole chart.
    store.getState().setMinZoom(Math.min(ZOOM.min, openingZoom(chart, area, EMBED_INSET, MAX_FIT, "fit")))
    void flow.setViewport(openingView(chart, area, EMBED_INSET, zoom))
  }, [flow, store, domNode, size, areaWidth, areaHeight, x, y, width, height])

  // The leaf states the last move entered. A resize reopens the view, then pans to them again.
  const followed = useRef<{ readonly active: ReadonlySet<string>; readonly entered: ReadonlyArray<string> }>({
    active: new Set(),
    entered: []
  })
  useEffect(() => {
    const last = followed.current
    if (last.active !== active) {
      const entered = flow
        .getNodes()
        .map(({ data }) => data.state)
        .filter(({ id, children }) => children.length === 0 && active.has(id) && !last.active.has(id))
        .map(({ id }) => id)
      followed.current = { active, entered: entered.length > 0 ? entered : last.entered }
      if (entered.length === 0) return
    }
    const leaves = followed.current.entered.filter((id) => active.has(id)).map(flowId)
    const [first] = leaves
    if (areaWidth === 0 || first === undefined) return
    const view = flow.getViewport()
    const room = roomIn({ width: areaWidth, height: areaHeight }, EMBED_INSET)
    const shown = {
      x: (EMBED_INSET.x - view.x) / view.zoom,
      y: (EMBED_INSET.top - view.y) / view.zoom,
      width: room.width / view.zoom,
      height: room.height / view.zoom
    }
    if (leaves.some((id) => flow.isNodeIntersecting({ id }, shown, false))) return
    const box = flow.getNodesBounds([first])
    // Linear keeps the zoom steady through the pan.
    void flow.setCenter(box.x + box.width / 2, box.y + box.height / 2, {
      zoom: view.zoom,
      duration: moving(250),
      interpolate: "linear"
    })
  }, [flow, active, size, areaWidth, areaHeight, x, y, width, height])
  return null
}
