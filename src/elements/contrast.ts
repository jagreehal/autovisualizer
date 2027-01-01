/**
 * `element.checkContrast()`: what a chart shows right now, measured against WCAG. Text is held to 4.5:1 against what
 * is behind it (3:1 when large), and lines, outlines and icons to 3:1. It reads the colours the browser painted, so
 * it judges a page's own theme and any preset the same way.
 */

/** One thing drawn, and how it stands against what is behind it. */
export interface ContrastMark {
  readonly kind: "text" | "line" | "outline" | "icon"
  /** The text, or the name of what the mark belongs to. */
  readonly label: string
  readonly foreground: string
  readonly background: string
  readonly ratio: number
  readonly required: number
}

type Rgba = readonly [number, number, number, number]
const WHITE: Rgba = [255, 255, 255, 1]

/** Any CSS colour as the browser resolves it, by painting a pixel with it. */
function reader() {
  const context = new OffscreenCanvas(1, 1).getContext("2d", { willReadFrequently: true })
  return (colour: string): Rgba => {
    if (context === null) return [0, 0, 0, 0]
    context.clearRect(0, 0, 1, 1)
    context.fillStyle = colour
    context.fillRect(0, 0, 1, 1)
    const [r = 0, g = 0, b = 0, a = 0] = context.getImageData(0, 0, 1, 1).data
    return [r, g, b, a / 255]
  }
}

const over = (top: Rgba, under: Rgba): Rgba => [
  top[0] * top[3] + under[0] * (1 - top[3]),
  top[1] * top[3] + under[1] * (1 - top[3]),
  top[2] * top[3] + under[2] * (1 - top[3]),
  1
]
const faded = (colour: Rgba, opacity: number): Rgba => [colour[0], colour[1], colour[2], colour[3] * opacity]

const luminance = (colour: Rgba) => {
  const [r = 0, g = 0, b = 0] = colour.slice(0, 3).map((channel) => {
    const value = channel / 255
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
const ratioOf = (a: Rgba, b: Rgba) => {
  const [hi = 0, lo = 0] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (hi + 0.05) / (lo + 0.05)
}
const hex = (colour: Rgba) =>
  `#${colour
    .slice(0, 3)
    .map((channel) => Math.round(channel).toString(16).padStart(2, "0"))
    .join("")}`

/** The element above `element`, through the shadow root it is in. */
const above = (element: Element): Element | null => {
  if (element.parentElement !== null) return element.parentElement
  const root = element.getRootNode()
  return root instanceof ShadowRoot ? root.host : null
}
const lineage = (element: Element) => {
  const chain: Array<Element> = []
  for (let at: Element | null = element; at !== null; at = above(at)) chain.push(at)
  return chain
}
const within = (root: ParentNode): ReadonlyArray<Element> =>
  [...root.querySelectorAll("*")].flatMap((element) =>
    element.shadowRoot === null ? [element] : [element, ...within(element.shadowRoot)]
  )

const DRAWN = new Set(["path", "circle", "line", "rect", "polyline"])
/** Below this, a line is the colour of what it lies on: a casing, drawn to part two lines, not to be seen. */
const CASING = 1.1

/** Everything `chart` draws now that WCAG has a number for. Pass `failing` to keep only what falls short. */
export function contrastOf(chart: Element, only: "all" | "failing" = "all"): ReadonlyArray<ContrastMark> {
  const rgba = reader()
  const behind = (element: Element | null): Rgba => {
    if (element === null) return WHITE
    const layers: Array<Rgba> = []
    for (const at of lineage(element)) {
      const layer = rgba(getComputedStyle(at).backgroundColor)
      if (layer[3] > 0) layers.push(layer)
      if (layer[3] === 1) break
    }
    return layers.reduceRight((under, layer) => over(layer, under), WHITE)
  }
  const opacityOf = (element: Element) =>
    lineage(element).reduce((opacity, at) => opacity * Number(getComputedStyle(at).opacity), 1)
  const off = (element: Element) => element.closest("[disabled],[aria-disabled=true]") !== null
  const nameOf = (element: Element) =>
    (element.closest("[aria-label]")?.getAttribute("aria-label") ?? element.textContent ?? "").trim().slice(0, 40)

  const marks: Array<ContrastMark> = []
  const add = (kind: ContrastMark["kind"], label: string, colour: Rgba, under: Rgba, required: number) => {
    const shown = over(colour, under)
    const ratio = Math.round(ratioOf(shown, under) * 100) / 100
    if (kind !== "text" && ratio < CASING) return
    marks.push({ kind, label, foreground: hex(shown), background: hex(under), ratio, required })
  }

  for (const element of within(chart.shadowRoot ?? chart)) {
    const style = getComputedStyle(element)
    const box = element.getBoundingClientRect()
    const hidden = box.width === 0 || box.height === 0 || style.visibility === "hidden" || style.display === "none"
    if (hidden || off(element) || element.closest(".sr-only,.react-flow__attribution") !== null) continue
    const opacity = opacityOf(element)
    if (opacity === 0) continue
    const under = behind(element)

    const text = [...element.childNodes]
      .filter((node) => node.nodeType === Node.TEXT_NODE)
      .map((node) => node.textContent?.trim() ?? "")
      .filter(Boolean)
      .join(" ")
    if (text !== "") {
      const size = Number.parseFloat(style.fontSize)
      const large = size >= 24 || (size >= 18.66 && Number(style.fontWeight) >= 700)
      add("text", text.slice(0, 40), faded(rgba(style.color), opacity), under, large ? 3 : 4.5)
    }
    if (element instanceof SVGElement && DRAWN.has(element.tagName) && style.stroke !== "none") {
      const strength = opacity * Number.parseFloat(style.strokeOpacity || "1")
      const stroke = faded(rgba(style.stroke), strength)
      if (stroke[3] > 0 && Number.parseFloat(style.strokeWidth) > 0)
        add(element.closest("svg.lucide") === null ? "line" : "icon", nameOf(element), stroke, under, 3)
    }
    // The outlines a reader needs: a state's, a group's, and the edge of each control over the chart.
    if (element.matches("[role=group],[data-outline]") && Number.parseFloat(style.borderTopWidth) > 0) {
      const border = faded(rgba(style.borderTopColor), opacity)
      if (border[3] > 0 && style.borderTopStyle !== "none")
        add("outline", nameOf(element), border, behind(above(element)), 3)
    }
  }
  return only === "all" ? marks : marks.filter((mark) => mark.ratio < mark.required)
}
