import type { Laidout } from "./layout"

/** Moving between states with the keyboard. */
export const stateUnder = (target: EventTarget) =>
  target instanceof HTMLElement ? target.dataset["stateId"] : undefined

/** The state Tab lands on before the reader has moved: an active one, or the first drawn. */
export function firstLeaf(laidout: Laidout, active: ReadonlySet<string>): string | undefined {
  const leaves = laidout.nodes.filter((node) => node.data.state.children.length === 0)
  return (leaves.find((node) => active.has(node.data.state.id)) ?? leaves[0])?.data.state.id
}

const ARROWS = new Map<string, readonly [number, number]>([
  ["ArrowRight", [1, 0]],
  ["ArrowLeft", [-1, 0]],
  ["ArrowDown", [0, 1]],
  ["ArrowUp", [0, -1]]
])

/** The state an arrow key moves to: the nearest one that way, favouring those most nearly in line. */
export function neighbour(from: HTMLElement, key: string): HTMLElement | undefined {
  const arrow = ARROWS.get(key)
  if (arrow === undefined) return undefined
  const centre = (element: Element) => {
    const box = element.getBoundingClientRect()
    return { x: box.left + box.width / 2, y: box.top + box.height / 2 }
  }
  const here = centre(from)
  const chart = from.closest(".react-flow")
  let best: { readonly element: HTMLElement; readonly cost: number } | undefined
  for (const element of chart?.querySelectorAll<HTMLElement>("[data-state-id]") ?? []) {
    if (element === from) continue
    const there = centre(element)
    const along = (there.x - here.x) * arrow[0] + (there.y - here.y) * arrow[1]
    const across = Math.abs((there.x - here.x) * arrow[1]) + Math.abs((there.y - here.y) * arrow[0])
    // Only states ahead, and none more off to the side than they are ahead.
    if (along <= 1 || across > along * 2) continue
    const cost = along + across * 2
    if (best === undefined || cost < best.cost) best = { element, cost }
  }
  return best?.element
}
