import { useReactFlow, useStore, useStoreApi } from "@xyflow/react"
import { useEffect, useRef } from "react"

import { EMBED_INSET, MAX_FIT, ZOOM, openingView, openingZoom, roomIn } from "./geometry"
import { flowId } from "./layout"

import type { Viewport } from "@xyflow/react"
import type { ChartSize } from "./geometry"
import type { StateFlowNode } from "./layout"

/** The <auto-visualizer> element, step controls included: the shadow root's host sits inside it. */
export function fullscreenTarget(inside: HTMLElement) {
  const root = inside.getRootNode()
  return root instanceof ShadowRoot ? root.host.parentElement : inside.closest(".react-flow")
}

/** How long the view takes to move: no time for a reader who asks for less motion. */
export const moving = (ms: number) => (matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : ms)

/** How far a finger goes before it is a swipe, and which way is settled: less is a tap. */
const SWIPE = 10

const sameView = (a: Viewport, b: Viewport | undefined) => a.x === b?.x && a.y === b.y && a.zoom === b.zoom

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

  // The view last opened, and what it was opened for.
  const kept = useRef(false)
  // Where the last pan to a state ended: moved there by the chart, not by the reader.
  const panned = useRef<Viewport>(undefined)
  // When the pan under way will have ended: until then the view is the chart's too, wherever it has got to.
  const panning = useRef(0)
  const opened = useRef<{ readonly as: string; readonly view: Viewport }>(undefined)
  useEffect(() => {
    if (areaWidth === 0 || domNode === null) return
    // Full screen shows the whole chart, whatever its size on the page.
    const full = document.fullscreenElement !== null && document.fullscreenElement === fullscreenTarget(domNode)
    const chart = { x, y, width, height }
    // Details that grow under the chart make it shorter: a view the reader moved stays as it is.
    const now = flow.getViewport()
    const as = [full, size, areaWidth, x, y, width, height].join(" ")
    const was = opened.current
    const moved = !sameView(now, was?.view) && !sameView(now, panned.current) && performance.now() > panning.current
    if (was?.as === as && moved) {
      kept.current = true
      return
    }
    kept.current = false
    const area = { width: areaWidth, height: areaHeight }
    const zoom = openingZoom(chart, area, EMBED_INSET, MAX_FIT, full ? "fit" : size)
    // Pinches and the fit button can zoom out to the whole chart.
    store.getState().setMinZoom(Math.min(ZOOM.min, openingZoom(chart, area, EMBED_INSET, MAX_FIT, "fit")))
    const view = openingView(chart, area, EMBED_INSET, zoom)
    opened.current = { as, view }
    void flow.setViewport(view)
  }, [flow, store, domNode, size, areaWidth, areaHeight, x, y, width, height])

  // The browser keeps vertical swipes, to scroll the page, and ends the touch here once it has one.
  useEffect(() => {
    if (domNode === null) return
    let last: { readonly x: number; readonly y: number; readonly going?: "sideways" | "up or down" } | undefined
    const start = (event: TouchEvent) => {
      const [touch] = event.touches
      if (touch !== undefined && event.composedPath().includes(domNode)) last = { x: touch.clientX, y: touch.clientY }
    }
    const move = ({ touches: [touch, second] }: TouchEvent) => {
      if (touch === undefined || second !== undefined) {
        last = undefined
        return
      }
      const { clientX: x, clientY: y } = touch
      last ??= { x, y }
      const [across, along] = [x - last.x, y - last.y]
      if (last.going === undefined) {
        if (Math.hypot(across, along) < SWIPE) return
        // Settled once for the whole swipe, so scrolling past at a slant leaves the chart where it is.
        last = { ...last, going: Math.abs(across) > Math.abs(along) ? "sideways" : "up or down" }
      }
      if (last.going !== "sideways") return
      last = { ...last, x }
      const view = flow.getViewport()
      void flow.setViewport({ ...view, x: view.x + across })
    }
    const end = () => (last = undefined)
    // From above the chart, which keeps a single finger's start from the pan library.
    window.addEventListener("touchstart", start, { capture: true, passive: true })
    domNode.addEventListener("touchmove", move, { passive: true })
    domNode.addEventListener("touchend", end)
    domNode.addEventListener("touchcancel", end)
    return () => {
      window.removeEventListener("touchstart", start, { capture: true })
      domNode.removeEventListener("touchmove", move)
      domNode.removeEventListener("touchend", end)
      domNode.removeEventListener("touchcancel", end)
    }
  }, [flow, domNode])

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
    } else if (kept.current && !sameView(flow.getViewport(), panned.current)) return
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
    const duration = moving(250)
    panning.current = performance.now() + duration + 100
    // Linear keeps the zoom steady through the pan.
    void flow
      .setCenter(box.x + box.width / 2, box.y + box.height / 2, {
        zoom: view.zoom,
        duration,
        interpolate: "linear"
      })
      .then(() => (panned.current = flow.getViewport()))
  }, [flow, active, size, areaWidth, areaHeight, x, y, width, height])
  return null
}
