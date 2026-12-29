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
    await visualizer.openPanel("Validations")

    await expect(visualizer.panel("Validations")).toContainText("refund is unreachable")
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
    await visualizer.openPanel("Validations")

    await expect(visualizer.panel("Validations")).toContainText("home · GO")
    await expect(visualizer.summary).toContainText("1 unresolved")
  })

  test("a parallel machine shows every region's initial state as active", async ({ visualizer }) => {
    await visualizer.goto()
    await visualizer.sidebar.loadExample("parallel")

    await expect(visualizer.canvas.state("pending")).toHaveAttribute("aria-current", "true")
    await expect(visualizer.canvas.state("running")).toHaveAttribute("aria-current", "true")
    await expect(visualizer.canvas.state("approved")).not.toHaveAttribute("aria-current", "true")
  })

  test("an unexported @xstate/effect machine is named after its export", async ({ visualizer }) => {
    await visualizer.goto()
    await visualizer.sidebar.loadExample("approval")

    await expect(visualizer.summary).toContainText("machine: approvalMachine")
    await expect(visualizer.canvas.state("awaitingApproval")).toHaveAttribute("aria-current", "true")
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

    await expect(outline("a")).toHaveCSS("stroke", "rgb(0, 128, 0)")
    // Unset, the variable falls through to the default node colours.
    await expect(outline("b")).toHaveCSS("fill", "rgb(223, 227, 231)")
    await expect(outline("c")).toHaveCSS("stroke", "rgb(255, 0, 0)")
  })

  for (const direction of ["Left to right", "Top to bottom"]) {
    test(`${direction}: every line meets the outline of its states, or the ring of the active one`, async ({
      page,
      visualizer
    }) => {
      const figures = ["diamond", "hexagon", "circle", "parallelogram", "trapezoid", "cylinder", "stadium"]
      await visualizer.gotoWithCode(`import { createMachine } from "xstate"
export const flow = createMachine({
  id: "flow",
  initial: "start",
  states: {
    start: { tags: ["shape:diamond"], on: { ${figures.map((figure) => `to_${figure}: { target: "${figure}" }`).join(", ")} } },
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
      await page.getByRole("button", { name: "Canvas settings" }).click()
      await page.getByText(direction).click()
      await page.keyboard.press("Escape")
      // Turning the chart draws it again: wait for the first shape to follow the start, then for every line.
      const axis = direction === "Top to bottom" ? "y" : "x"
      const along = async (name: string) => (await visualizer.canvas.state(name).boundingBox())?.[axis] ?? NaN
      await expect
        .poll(async () => (await along("diamond")) - (await along("start")), { message: `laid out ${direction}` })
        .toBeGreaterThan(50)
      await expect(page.locator(".react-flow__edge-path")).toHaveCount(figures.length * 4)

      const ends = await page.evaluate(() => {
        const inScreen = (path: SVGPathElement, length: number) =>
          path.getPointAtLength(length).matrixTransform(path.getScreenCTM() ?? undefined)
        // The state itself is the last path of its drawing; its marks come before it.
        const outlines = [...document.querySelectorAll<HTMLElement>("[data-figure]")].map((state) => {
          const path = state.querySelector<SVGPathElement>(":scope > svg[aria-hidden] > path")
          if (path === null) throw new Error("a shaped state has no outline")
          const total = path.getTotalLength()
          return {
            active: state.getAttribute("aria-current") === "true",
            points: Array.from({ length: 2000 }, (_, i) => inScreen(path, (total * i) / 2000))
          }
        })
        return [...document.querySelectorAll<SVGPathElement>(".react-flow__edge-path")].flatMap((line) =>
          [0, line.getTotalLength()].map((length) => {
            const end = inScreen(line, length)
            const zoom = line.getScreenCTM()?.a ?? 1
            const nearest = outlines
              .map(({ active, points }) => ({
                active,
                distance: Math.min(...points.map((p) => Math.hypot(p.x - end.x, p.y - end.y))) / zoom
              }))
              .reduce((a, b) => (a.distance < b.distance ? a : b))
            // The outline is stroked 1px inside its box; the ring reaches 6px outside it.
            return Math.abs(nearest.distance - (nearest.active ? 7 : 1))
          })
        )
      })
      expect(ends).toHaveLength(figures.length * 8)
      expect(Math.max(...ends)).toBeLessThan(1.2)
    })
  }
})
