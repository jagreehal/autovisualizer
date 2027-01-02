import { describe, expect, it } from "vitest"
import { createMachine } from "xstate"

import { toMachineGraph } from "../machine/graph"

import { ringReach } from "./figure"
import { toSvg } from "./svg"

import type { Laidout, StateFlowNode, TransitionFlowEdge } from "./layout"

// A real machine's graph, laid out by hand: ELK needs a browser to measure text.
const graph = toMachineGraph(
  createMachine({
    id: "toggle",
    initial: "off",
    states: { off: { on: { TOGGLE: { target: "on" } } }, on: { on: { "A&B<C>": { target: "off" } } } }
  }),
  undefined
)

const state = (id: string, position: { x: number; y: number }, size: { width: number; height: number }) => {
  const found = [graph.root, ...graph.root.children].find((node) => node.id === id)
  if (found === undefined) throw new Error(`no state ${id}`)
  const node: StateFlowNode = {
    id: `s:${id}`,
    type: "state",
    position,
    ...size,
    parentId: id === "toggle" ? undefined : "s:toggle",
    data: {
      state: found,
      machineId: "toggle",
      isRoot: id === "toggle",
      isInitial: id === "toggle.off",
      isRegion: false,
      isUnreachable: false,
      hasUnresolved: false
    }
  }
  return node
}

const edges = graph.edges.map((edge, i): TransitionFlowEdge => ({
  id: edge.id,
  type: "transition",
  source: `s:${edge.source}`,
  target: `s:${edge.target}`,
  data: {
    edge,
    points: [
      { x: 120, y: 90 + i * 60 },
      { x: 260, y: 90 + i * 60 }
    ],
    rings: { source: 3, target: 3 },
    apart: { source: false, target: false },
    label: { x: 150, y: 73 + i * 60, width: 80, height: 34 }
  }
}))

const laidout: Laidout = {
  nodes: [
    state("toggle", { x: 0, y: 0 }, { width: 400, height: 220 }),
    state("toggle.off", { x: 28, y: 74 }, { width: 90, height: 46 }),
    state("toggle.on", { x: 280, y: 74 }, { width: 90, height: 46 })
  ],
  edges
}

const off = { active: ["toggle", "toggle.off"], caption: "start" }
const on = { active: ["toggle", "toggle.on"], caption: "TOGGLE" }

describe("toSvg", () => {
  it("keeps the exported SVG well-formed when a description includes terminal colour codes", () => {
    const nodes = laidout.nodes.map((node): StateFlowNode =>
      node.data.state.id === "toggle.off"
        ? { ...node, data: { ...node.data, lines: ["Status: \u001b[32mready\u001b[0m"] } }
        : node
    )
    const svg = toSvg({ ...laidout, nodes }, [off], { title: "Toggle" })

    expect(svg).toContain("ready")
    expect(svg.includes("\u001b")).toBe(false)
  })

  it("escapes a page colour used as a group outline", () => {
    const root = state("toggle", { x: 0, y: 0 }, { width: 400, height: 220 })
    const groupId = "s:group"
    const group = {
      ...root,
      id: groupId,
      parentId: root.id,
      data: { ...root.data, isRoot: false, state: { ...root.data.state, id: "group", key: "group" } }
    }
    const children = laidout.nodes.slice(1).map((node) => ({ ...node, parentId: groupId }))
    const svg = toSvg({ ...laidout, nodes: [root, group, ...children] }, [off], {
      title: "Toggle",
      colors: new Map([["group", 'red /* "warm" & bright */']])
    })
    expect(svg.includes('stroke="red /* &quot;warm&quot; &amp; bright */"')).toBe(true)
  })

  it("strikes a removed parallel group's name without striking its PARALLEL badge", () => {
    const root = state("toggle", { x: 0, y: 0 }, { width: 400, height: 220 })
    const group: StateFlowNode = {
      ...root,
      id: "s:group",
      parentId: root.id,
      data: {
        ...root.data,
        isRoot: false,
        state: { ...root.data.state, id: "group", key: "group", kind: "parallel" }
      }
    }
    const svg = toSvg({ nodes: [root, group], edges: [] }, [off], {
      title: "Toggle",
      changes: new Map([["group", "removed"]])
    })
    const header = svg.match(/<text[^>]*>(?:(?!<\/text>).)*PARALLEL<\/tspan><\/text>/)?.[0]
    expect(header).toBeDefined()
    expect(header).not.toMatch(/<text[^>]*text-decoration="line-through"/)
    expect(header).toMatch(/<tspan[^>]*text-decoration="line-through"[^>]*>group<\/tspan>/)
  })

  it("is deterministic: the same chart and frames give the same bytes", () => {
    expect(toSvg(laidout, [off, on], { title: "Toggle" })).toBe(toSvg(laidout, [off, on], { title: "Toggle" }))
  })

  it("numbers an event's choices, as the chart does", () => {
    const numbered = edges.map((flow, i) =>
      flow.data ? { ...flow, data: { ...flow.data, edge: { ...flow.data.edge, branch: i + 1 } } } : flow
    )
    const svg = toSvg({ ...laidout, edges: numbered }, [off], { title: "Toggle" })
    expect(svg).toContain('fill="var(--sc-pill)">1</text>')
    expect(svg).toContain('fill="var(--sc-pill)">2</text>')
  })

  it("draws a still image for one frame, with one thick outline on the active state", () => {
    const svg = toSvg(laidout, [off], { title: "Toggle" })
    expect(svg).not.toContain("@keyframes")
    expect(svg).toContain(">off</text>")
    expect(svg).toMatch(/stroke="var\(--sc-active\)" stroke-width="7.5"/)
    expect(svg).not.toContain('stroke="var(--sc-canvas)" stroke-width="4.5"')
  })

  it("stops lines at the ring of the state that is active", () => {
    // TOGGLE runs from 120 to 260 at y 90: `off` is its source, `on` its target.
    expect(toSvg(laidout, [off], { title: "Toggle" })).toContain('d="M123.8 90 L259.3 90"')
    expect(toSvg(laidout, [on], { title: "Toggle" })).toContain('d="M120.8 90 L256.3 90"')
    const both = toSvg(laidout, [off, on], { title: "Toggle" })
    expect(both).toContain('d="M123.8 90 L259.3 90"')
    expect(both).toContain('d="M120.8 90 L256.3 90"')
  })

  it("ends the start arrow at the outside of an inactive state's stroke", () => {
    const svg = toSvg(laidout, [on], {
      title: "Toggle",
      theme: { scheme: "light", colors: {}, lineWidth: 4, radius: 0 }
    })
    const arrow =
      /<g transform="translate\(([\d.]+) 82\)"[^>]*><circle cx="5" r="4"\/><path[^>]*\/><path d="M[\d.]+ -4\.5L([\d.]+) 0L/.exec(
        svg
      )
    // The initial state's left edge is x=28 and its 4px stroke is centred there.
    expect(Number(arrow?.[1]) + Number(arrow?.[2])).toBe(26)
  })

  it("adds 3px to the active outline in an animated SVG with wider lines", () => {
    const svg = toSvg(laidout, [off, on], {
      title: "Toggle",
      theme: { scheme: "light", colors: {}, lineWidth: 3 }
    })
    expect(svg).toContain('stroke="var(--sc-active)" stroke-width="9"')
  })

  it("ends an incoming arrow at the outside of a coloured active state's ring", () => {
    const incoming = edges[0]
    if (incoming.data === undefined) throw new Error("missing incoming transition")
    const chart = {
      ...laidout,
      edges: [
        {
          ...incoming,
          data: {
            ...incoming.data,
            points: [
              { x: 118, y: 90 },
              { x: 280, y: 90 }
            ],
            rings: { ...incoming.data.rings, target: ringReach(undefined, "left", 16, 90, 46) }
          }
        }
      ]
    }
    const svg = toSvg(chart, [on], {
      title: "Toggle",
      changes: new Map([["toggle.on", "added"]]),
      theme: { scheme: "light", colors: {}, lineWidth: 3 }
    })
    // The ring extends 4.5px beyond the outer half of the 3px state stroke.
    expect(svg).toMatch(/d="M119.5 90 L274 90"[^>]*marker-end=/)
  })

  it("keeps the added outline visible on an active state in a comparison", () => {
    const svg = toSvg(laidout, [off], {
      title: "Toggle",
      changes: new Map([["toggle.off", "added"]])
    })
    expect(svg).toMatch(/fill="color-mix\(in oklab, var\(--sc-added\) 18%[^"]*" stroke="var\(--sc-added\)"/)
    expect(svg).toMatch(/stroke="var\(--sc-active\)" stroke-width="10.5"/)
    // The canvas shows between the two colours.
    expect(svg).toContain('stroke="var(--sc-canvas)" stroke-width="4.5"')
  })

  it("keeps a visible gap outside the state outline when exporting a comparison with thicker lines", () => {
    const svg = toSvg(laidout, [off, on], {
      title: "Toggle",
      changes: new Map([["toggle.off", "added"]]),
      theme: { scheme: "light", colors: {}, lineWidth: 3 }
    })
    const gapStrokeWidth = /stroke="var\(--sc-canvas\)" stroke-width="([\d.]+)"/.exec(svg)?.[1]
    // The state's own line covers the first 3px.
    expect((Number(gapStrokeWidth) - 3) / 2).toBe(1.5)
  })

  it("caps the outline of a page-coloured shape at the same width as the live chart", () => {
    const nodes = laidout.nodes.map((node): StateFlowNode => {
      if (node.data.state.id !== "toggle.off") return node
      return {
        ...node,
        width: 180,
        height: 90,
        data: { ...node.data, state: { ...node.data.state, tags: ["shape:diamond"] } }
      }
    })
    const svg = toSvg({ nodes, edges: [] }, [off], {
      title: "Toggle",
      colors: new Map([["toggle.off", "rebeccapurple"]]),
      theme: { scheme: "light", colors: {}, lineWidth: 4 }
    })
    const diamond = svg.match(/<path[^>]*fill="color-mix\(in oklab, rebeccapurple 18%[^>]*>/)?.[0]
    expect(diamond).toContain('stroke-width="2"')
  })

  it("animates several frames, and holds the last one for readers who ask for less motion", () => {
    const svg = toSvg(laidout, [off, on], { title: "Toggle" })
    expect(svg).toContain("Step 2 of 2: TOGGLE")
    expect(svg).toContain("@media (prefers-reduced-motion:no-preference){@keyframes")
    // Outside the motion query the rings sit at their last frame: off hidden, on shown.
    expect(svg).toMatch(/ \.r\d+\{opacity:0\}.* \.r\d+\{opacity:1\}/)
    // Keyframe names are page-global: two animated charts inlined in one page must not share them.
    expect(svg).toMatch(/@keyframes autoviz-[a-z0-9]+-r\d+\{/)
    expect(svg).toMatch(/animation:autoviz-[a-z0-9]+-c\d+ /)
    expect(svg).not.toContain("\u0000")
  })

  it("gives different traces different scopes, even with the same captions", () => {
    const scopeOf = (svg: string) => /id="(autoviz-[a-z0-9]+)"/.exec(svg)?.[1]
    const same = { caption: "step" }
    const forward = toSvg(
      laidout,
      [
        { ...off, ...same },
        { ...on, ...same }
      ],
      { title: "Toggle" }
    )
    const back = toSvg(
      laidout,
      [
        { ...on, ...same },
        { ...off, ...same }
      ],
      { title: "Toggle" }
    )
    const slower = toSvg(
      laidout,
      [
        { ...off, ...same },
        { ...on, ...same }
      ],
      { title: "Toggle", stepMs: 3000 }
    )
    expect(new Set([scopeOf(forward), scopeOf(back), scopeOf(slower)]).size).toBe(3)
  })

  it("follows the reader's scheme by default, and keeps a themed chart to the scheme it was read in", () => {
    const plain = toSvg(laidout, [off], { title: "Toggle" })
    expect(plain).toContain("prefers-color-scheme:dark")
    const theme = { scheme: "light", colors: { active: "teal" }, radius: 2, eventRadius: 17 } as const
    const themed = toSvg(laidout, [off], { title: "Toggle", theme })
    expect(themed).not.toContain("prefers-color-scheme")
    expect(themed).toContain("{color-scheme:light;")
    expect(themed).toContain("--sc-active:teal")
    expect(themed).toContain('width="90" height="46" rx="2"')
    expect(themed).toContain('height="34" rx="17"')
  })

  it("escapes text and scopes ids, so it can be inlined in any page", () => {
    const svg = toSvg(laidout, [off], { title: "<Toggle>" })
    expect(svg).toContain("A&amp;B&lt;C&gt;")
    expect(svg).toContain("<title")
    expect(svg).not.toContain("<Toggle>")
    expect(svg).toMatch(/marker-end="url\(#autoviz-[a-z0-9]+-arrow\)"/)
  })

  it("keeps the SVG stylesheet valid XML when a custom font name contains an ampersand", () => {
    const svg = toSvg(laidout, [off], {
      title: "Toggle",
      theme: { scheme: "light", colors: {}, font: '"R&D Sans", sans-serif' }
    })
    const stylesheet = svg.match(/<style>(.*?)<\/style>/s)?.[1]
    expect(stylesheet).toContain("R&amp;D Sans")
  })

  it("draws shape: tags as outlines and washes color: tags", () => {
    const figureGraph = toMachineGraph(
      createMachine({
        id: "order",
        initial: "validate",
        states: {
          validate: { tags: ["shape:rect"], on: { NEXT: { target: "approval" } } },
          approval: { tags: ["shape:diamond", "color:#6b71a8"], on: { yes: { target: "done" } } },
          done: { type: "final", tags: ["end"] }
        }
      }),
      undefined
    )
    const node = (id: string, position: { x: number; y: number }, size: { width: number; height: number }) => {
      const found = [figureGraph.root, ...figureGraph.root.children].find((s) => s.id === id)
      if (found === undefined) throw new Error(`no state ${id}`)
      const flow: StateFlowNode = {
        id: `s:${id}`,
        type: "state",
        position,
        ...size,
        parentId: id === "order" ? undefined : "s:order",
        data: {
          state: found,
          machineId: "order",
          isRoot: id === "order",
          isInitial: id === "order.validate",
          isRegion: false,
          isUnreachable: false,
          hasUnresolved: false
        }
      }
      return flow
    }
    const figureLaidout: Laidout = {
      nodes: [
        node("order", { x: 0, y: 0 }, { width: 420, height: 260 }),
        node("order.validate", { x: 28, y: 74 }, { width: 120, height: 46 }),
        node("order.approval", { x: 180, y: 74 }, { width: 120, height: 60 }),
        node("order.done", { x: 330, y: 74 }, { width: 90, height: 40 })
      ],
      edges: []
    }
    const svg = toSvg(figureLaidout, [{ active: ["order", "order.validate"], caption: "start" }], {
      title: "Order"
    })
    // The diamond, 180,74 120×60 inside the 28px-padded machine, washed by its colour tag.
    expect(svg).toContain('<path d="M240 74 L300 104 L240 134 L180 104 Z" fill="color-mix(in oklab, #6b71a8 18%')
    // An unknown-to-shapes tag like `end` changes nothing: the final keeps its box and ring mark.
    expect(svg).toMatch(/<rect x="[\d.]+" y="[\d.]+" width="90" height="40" rx="10" fill="var\(--sc-final-fill\)"/)
    // The active ring follows the rect shape's outline.
    expect(svg).toMatch(/<g class="r0"[^>]*><path d="M/)
  })

  describe("draws what the live chart does", () => {
    const order = toMachineGraph(
      createMachine({
        id: "order",
        initial: "waiting",
        states: {
          waiting: { description: "For the customer", after: { 1000: { target: "failed" } } },
          paid: { type: "final" },
          failed: { type: "final", tags: ["error"] }
        }
      }),
      undefined
    )
    const draw = (active: string, colors?: ReadonlyMap<string, string>) => {
      const nodes = [order.root, ...order.root.children].map((found, i): StateFlowNode => ({
        id: `s:${found.id}`,
        type: "state",
        position: i === 0 ? { x: 0, y: 0 } : { x: 28 + i * 100, y: 74 },
        width: i === 0 ? 500 : 90,
        height: i === 0 ? 220 : 72,
        parentId: i === 0 ? undefined : `s:${order.root.id}`,
        data: {
          state: found,
          machineId: "order",
          isRoot: i === 0,
          isInitial: found.key === "waiting",
          isRegion: false,
          isUnreachable: found.key === "paid",
          hasUnresolved: false,
          lines: found.description === undefined ? [] : [found.description]
        }
      }))
      const moved = edges.slice(0, 1).flatMap((flow) => {
        const edge = order.edges[0]
        return flow.data === undefined || edge === undefined ? [] : [{ ...flow, data: { ...flow.data, edge } }]
      })
      return toSvg({ nodes, edges: moved }, [{ active: ["order", `order.${active}`], caption: "start" }], {
        title: "Order",
        colors
      })
    }

    it("gives an active final one outline, and keeps its fill", () => {
      const svg = draw("failed")
      expect(svg).toContain('stroke="var(--sc-active)" stroke-width="7.5"')
      expect(svg).toContain('fill="none" stroke="var(--sc-active)" stroke-width="1.5"')
      expect(svg).not.toContain('stroke="var(--sc-canvas)" stroke-width="4.5"')
      expect(svg).toContain('fill="var(--sc-error-final-fill)"')
    })

    it("marks a failed final with a cross, a timer with a clock and an unreachable state with a warning", () => {
      const svg = draw("waiting")
      expect(svg).toContain("M15 9l-6 6M9 9l6 6")
      expect(svg).toContain("M12 6v6l4 2")
      expect(svg).toContain('fill="var(--sc-warn)"')
    })

    it("writes a state's description and points the start arrow at its ring", () => {
      const svg = draw("waiting")
      expect(svg).toContain(">For the customer</text>")
      // The state's left edge is at 128; the arrow's tip is at 124.2, outside its ring.
      expect(svg).toContain('<g transform="translate(102 82)"')
      expect(svg).toContain("L22.3 0L")
    })

    it("washes a state in the colour the page gave it, escaped", () => {
      const svg = draw("waiting", new Map([["order.waiting", 'red" onload="x']]))
      expect(svg).toContain("color-mix(in oklab, red&quot; onload=&quot;x 18%")
    })
  })
})
