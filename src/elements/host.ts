/** The `<auto-visualizer>` element a chart is drawn in. */
import { EMBED_INSET, openingZoom } from "@/canvas/geometry"

import type { ChartSize, Size } from "@/canvas/geometry"

/** The element in the page that `anchor`, in its shadow root, belongs to. */
export function hostOf(anchor: Element | null): HTMLElement | null {
  const root = anchor?.getRootNode()
  return root instanceof ShadowRoot ? root.host.parentElement : null
}

/** Puts `methods` on `element` for the page to call, and returns what takes them off again. */
export function attach<Methods extends Readonly<Record<string, Function>>>(
  element: HTMLElement | null,
  methods: Methods
) {
  if (element === null) return undefined
  Object.assign(element, methods)
  return () => {
    for (const name of Object.keys(methods)) Reflect.deleteProperty(element, name)
  }
}

// The height the chart fits itself to when the page sets none: tall enough to read, short enough to scroll past.
const MIN_HEIGHT = 240
export const MAX_HEIGHT = 720

/** The canvas height that shows `chart` at the zoom it opens at (fitted, never above 100%), in a `width`-wide element. */
export function fitHeight(chart: Size, width: number, size: ChartSize) {
  const zoom = openingZoom(chart, { width, height: MAX_HEIGHT }, EMBED_INSET, 1, size)
  const height = chart.height * zoom + EMBED_INSET.top + EMBED_INSET.bottom
  return Math.min(MAX_HEIGHT, Math.max(MIN_HEIGHT, height))
}

/**
 * Whether the page gives the element a height of its own. page.ts sizes it by --autoviz-fit only when the page
 * doesn't; set that to 1px for a moment and see whether the element follows. Restored before the browser paints.
 */
export function pageSetsHeight(element: HTMLElement) {
  const before = element.style.getPropertyValue("--autoviz-fit")
  element.style.setProperty("--autoviz-fit", "1px")
  const followed = element.getBoundingClientRect().height <= 1
  if (before) element.style.setProperty("--autoviz-fit", before)
  else element.style.removeProperty("--autoviz-fit")
  return !followed
}

/** Sizes the element to its chart, plus `below` px of bar and caption. page.ts reads it when the page sets no height. */
export function fitTo(element: HTMLElement, chart: Size, width: number, size: ChartSize, below: number) {
  element.style.setProperty("--autoviz-fit", `${Math.round(fitHeight(chart, width, size) + below)}px`)
}
