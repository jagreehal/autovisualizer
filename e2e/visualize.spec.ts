import { expect, test } from "./fixtures"

test.describe("Visualizing a machine", () => {
  test("the checkout example draws every state with the initial state active", async ({ visualizer }) => {
    await visualizer.goto()

    for (const name of ["idle", "cart", "address", "payment", "declined", "refund", "confirmed"]) {
      await expect(visualizer.canvas.state(name)).toBeVisible()
    }
    await expect(visualizer.canvas.state("idle")).toHaveAttribute("aria-current", "true")
    await expect(visualizer.summary).toContainText("7 states")
    await expect(visualizer.summary).toContainText("10 transitions")
  })

  test("literal targets inside a v6 guard become numbered branch edges", async ({ visualizer }) => {
    await visualizer.goto()

    await expect(visualizer.canvas.pills("FAIL (branch 1)")).toHaveCount(1)
    await expect(visualizer.canvas.pills("FAIL (branch 2)")).toHaveCount(1)
    await expect(visualizer.summary).toContainText("3 inferred")
  })

  test("validations flag an unreachable state", async ({ visualizer }) => {
    await visualizer.goto()
    await expect(visualizer.summary).toContainText("1 unreachable")
    await expect(visualizer.canvas.state("refund").getByRole("img", { name: /Unreachable/ })).toBeVisible()
  })

  test("a transition function with a computed target is reported, not drawn", async ({ visualizer }) => {
    await visualizer.gotoWithCode(`import { createMachine } from "xstate"
const pick = (to: string) => to
export const router = createMachine({
  id: "router",
  initial: "home",
  states: {
    home: { on: { GO: ({ event }) => ({ target: pick(event.to) }) } },
    away: {}
  }
})`)
    await visualizer.assertLoaded()
    await expect(visualizer.canvas.state("home").getByRole("img", { name: /computes its target/ })).toBeVisible()
    await expect(visualizer.summary).toContainText("1 unresolved")
  })

  test("a parallel machine shows every region's initial state as active", async ({ visualizer }) => {
    await visualizer.goto()
    await visualizer.loadExample("player")

    await expect(visualizer.canvas.state("stopped")).toHaveAttribute("aria-current", "true")
    await expect(visualizer.canvas.state("audible")).toHaveAttribute("aria-current", "true")
    await expect(visualizer.canvas.state("muted")).not.toHaveAttribute("aria-current", "true")
  })

  test("an unexported @xstate/effect machine is named after its export", async ({ visualizer }) => {
    await visualizer.goto()
    await visualizer.loadExample("upload")

    await expect(visualizer.summary).toContainText("machine: uploadMachine")
    await expect(visualizer.canvas.state("choosing")).toHaveAttribute("aria-current", "true")
  })

  test("a shape's CSS variable colours that shape, below a state's own color: tag", async ({ page, visualizer }) => {
    await visualizer.gotoWithCode(`import { createMachine } from "xstate"
export const flow = createMachine({
  id: "flow",
  initial: "a",
  states: {
    a: { tags: ["shape:diamond"], on: { GO: { target: "b" } } },
    b: { tags: ["shape:hexagon"], on: { GO: { target: "c" } } },
    c: { tags: ["shape:diamond", "color:red"] }
  }
})`)
    await visualizer.assertLoaded()
    await page.addStyleTag({ content: ":root { --autoviz-shape-diamond: rgb(0, 128, 0); }" })
    const outline = (key: string) => visualizer.canvas.state(key).locator("svg > path").first()

    // Active, the accent is its one outline: a stroke 6px wide, half of it outside the shape.
    const rings = visualizer.canvas.state("a").locator("svg > g > path")
    await expect(rings).toHaveCount(1)
    await expect(rings).toHaveCSS("stroke-width", "6px")
    await expect(outline("a")).not.toHaveCSS("stroke", "rgb(0, 128, 0)")
    // Unset, the variable falls through to the default node colours.
    await expect(outline("b")).toHaveCSS("fill", "rgb(255, 255, 255)")
    await visualizer.canvas.send("GO")
    await expect(outline("a")).toHaveCSS("stroke", "rgb(0, 128, 0)")
    // Red, a shade darker to stand 3:1 from a light chart.
    await expect(outline("c")).toHaveCSS("stroke", /^oklch\(0\.\d+ 0\.2\d* 29/)
  })

  for (const direction of ["Left to right", "Top to bottom"]) {
    test(`${direction}: every line meets the outline of its states, or the ring of the active one`, async ({
      page,
      visualizer
    }) => {
      // One way round, the active state has a colour of its own, so its ring stands further out.
      const coloured = direction === "Left to right"
      const figures = ["diamond", "hexagon", "circle", "parallelogram", "trapezoid", "cylinder", "stadium"]
      await visualizer.gotoWithCode(`import { createMachine } from "xstate"
export const flow = createMachine({
  id: "flow",
  initial: "start",
  states: {
    start: { tags: ["shape:diamond"${coloured ? ', "color:red"' : ""}], on: { ${figures.map((figure) => `to_${figure}: { target: "${figure}" }`).join(", ")} } },
    ${figures
      .map(
        (figure) =>
          `${figure}: { tags: ["shape:${figure}"], on: { a: { target: "end" }, b: { target: "end" }, c: { target: "start" } } }`
      )
      .join(",\n    ")},
    end: { tags: ["shape:hexagon"] }
  }
})`)
      await visualizer.assertLoaded()
      // The chart picks a direction, and the button offers the other one.
      const turn = page.getByRole("button", { name: /^Lay out/ })
      if ((await turn.getAttribute("aria-label")) === `Lay out ${direction.toLowerCase()}`) await turn.click()
      // Turning the chart draws it again: wait for the first shape to follow the start, then for every line.
      const axis = direction === "Top to bottom" ? "y" : "x"
      const along = async (name: string) => (await visualizer.canvas.state(name).boundingBox())?.[axis] ?? NaN
      await expect
        .poll(async () => (await along("diamond")) - (await along("start")), { message: `laid out ${direction}` })
        .toBeGreaterThan(50)
      await expect(page.locator(".react-flow__edge-path")).toHaveCount(figures.length * 4)

      const ends = await page.locator(".react-flow").evaluate(
        (chart, ring) => {
          const inScreen = (path: SVGPathElement, length: number) =>
            path.getPointAtLength(length).matrixTransform(path.getScreenCTM() ?? undefined)
          // The state itself is the last path of its drawing; its marks come before it.
          const outlines = [...chart.querySelectorAll<HTMLElement>("[data-figure]")].map((state) => {
            const path = state.querySelector<SVGPathElement>(":scope > svg[aria-hidden] > path")
            if (path === null) throw new Error("a shaped state has no outline")
            const total = path.getTotalLength()
            return {
              active: state.getAttribute("aria-current") === "true",
              points: Array.from({ length: 2000 }, (_, i) => inScreen(path, (total * i) / 2000))
            }
          })
          return [...chart.querySelectorAll<SVGPathElement>(".react-flow__edge-path")].flatMap((line) =>
            [0, line.getTotalLength()].map((length) => {
              const end = inScreen(line, length)
              const zoom = line.getScreenCTM()?.a ?? 1
              const nearest = outlines
                .map(({ active, points }) => ({
                  active,
                  distance: Math.min(...points.map((p) => Math.hypot(p.x - end.x, p.y - end.y))) / zoom
                }))
                .reduce((a, b) => (a.distance < b.distance ? a : b))
              // The outline is stroked 1px inside its box; a line stops at the ring of an active one.
              return Math.abs(nearest.distance - (nearest.active ? 1 + ring : 1))
            })
          )
        },
        coloured ? 4.5 : 3
      )
      expect(ends).toHaveLength(figures.length * 8)
      expect(Math.max(...ends)).toBeLessThan(1.2)
    })
  }
})
