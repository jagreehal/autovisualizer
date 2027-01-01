import { expect, test } from "./fixtures"
import { docsPage, RAILWAY, shows, TOGGLE_JSON, zoomOf } from "./docs-page"

test.describe("<auto-visualizer> layout", () => {
  test("goes full screen and back, the chart refitted to each size", async ({ page, baseURL }) => {
    await docsPage(
      page,
      baseURL,
      `<auto-visualizer id="json" src="/toggle.machine.json" style="height: 300px"></auto-visualizer>`
    )
    const chart = page.locator("#json")
    const off = chart.getByRole("group", { name: "off", exact: true })
    await expect(off).toBeVisible()
    const small = await off.boundingBox()

    await chart.getByRole("button", { name: "Full screen", exact: true }).click()
    await expect.poll(() => page.evaluate(() => document.fullscreenElement?.id)).toBe("json")
    // Refitted to the bigger box: the state grows.
    await expect.poll(async () => (await off.boundingBox())?.width ?? 0).toBeGreaterThan(small?.width ?? 0)

    await chart.getByRole("button", { name: "Exit full screen" }).click()
    await expect.poll(() => page.evaluate(() => document.fullscreenElement)).toBeNull()
    await expect(chart).toHaveCSS("height", "300px")
  })

  test("lays a long chain out top to bottom in a wide column", async ({ page, baseURL }) => {
    await docsPage(
      page,
      baseURL,
      `<div style="width: 1100px"><auto-visualizer id="chain" definition='${JSON.stringify(RAILWAY)}'></auto-visualizer></div>`
    )
    const chart = page.locator("#chain")
    const first = await chart.getByRole("group", { name: "validate", exact: true }).boundingBox()
    const last = await chart.getByRole("group", { name: "confirm", exact: true }).boundingBox()
    if (first === null || last === null) throw new Error("the states have no box")
    expect(last.y - first.y).toBeGreaterThan(Math.abs(last.x - first.x))
  })

  test("on a phone the controls leave the credit clear, and the view jumps for a reader who asks for less motion", async ({
    page,
    baseURL
  }) => {
    await page.emulateMedia({ reducedMotion: "reduce" })
    await docsPage(
      page,
      baseURL,
      `<div style="width: 320px"><auto-visualizer id="phone" direction="right" definition='${JSON.stringify(RAILWAY)}'></auto-visualizer></div>`
    )
    const chart = page.locator("#phone")
    const fit = chart.getByRole("button", { name: "Fit to screen" })
    const controls = await chart.locator('[part="controls"]').boundingBox()
    const credit = await chart.getByRole("link", { name: "React Flow" }).boundingBox()
    expect((credit?.y ?? 0) + (credit?.height ?? 0)).toBeLessThanOrEqual(controls?.y ?? 0)

    await expect.poll(() => zoomOf(chart)).toBeCloseTo(0.6)
    const [soon, settled] = await fit.evaluate(async (button: HTMLButtonElement) => {
      const root = button.getRootNode()
      const view = () =>
        root instanceof ShadowRoot && root.querySelector<HTMLElement>(".react-flow__viewport")?.style.transform
      button.click()
      await new Promise((resolve) => setTimeout(resolve, 60))
      const first = view()
      await new Promise((resolve) => setTimeout(resolve, 400))
      return [first, view()]
    })
    expect(soon).toBe(settled)
    expect(await zoomOf(chart)).toBeLessThan(0.6)
  })

  test("size picks between the whole chart, a fixed zoom and readable labels", async ({ page, baseURL }) => {
    const walkthrough = JSON.stringify(Array.from({ length: 6 }, () => ({ event: "ok" })))
    const chart = (id: string, width: number, size: string) =>
      `<div style="width: ${width}px"><auto-visualizer id="${id}" direction="right" ${size}
         definition='${JSON.stringify(RAILWAY)}' walkthrough='${walkthrough}'></auto-visualizer></div>`
    await docsPage(
      page,
      baseURL,
      chart("default", 1100, "") +
        chart("narrow", 320, "") +
        chart("compared", 320, `base='${JSON.stringify(RAILWAY)}'`) +
        chart("fit", 200, 'size="fit"') +
        chart("fixed", 700, 'size="0.8"')
    )
    await expect.poll(() => zoomOf(page.locator("#default"))).toBeCloseTo(0.6)

    // However little of it fits, it opens readable, where the machine starts.
    const narrow = page.locator("#narrow")
    await narrow.scrollIntoViewIfNeeded()
    await expect.poll(() => zoomOf(narrow)).toBeCloseTo(0.6)
    await expect.poll(() => shows(narrow, "validate")).toBe(true)
    expect(await shows(narrow, "confirm")).toBe(false)
    await narrow.getByRole("button", { name: "Fit to screen" }).click()
    await expect.poll(() => shows(narrow, "validate")).toBe(true)
    await expect.poll(() => shows(narrow, "confirm")).toBe(true)
    // A comparison shows every change.
    const compared = page.locator("#compared")
    await compared.scrollIntoViewIfNeeded()
    await expect.poll(() => shows(compared, "validate")).toBe(true)
    await expect.poll(() => shows(compared, "confirm")).toBe(true)

    const fit = page.locator("#fit")
    await fit.scrollIntoViewIfNeeded()
    await expect.poll(() => zoomOf(fit)).toBeLessThan(0.1)
    await expect.poll(() => shows(fit, "validate")).toBe(true)
    await expect.poll(() => shows(fit, "confirm")).toBe(true)

    const fixed = page.locator("#fixed")
    await fixed.scrollIntoViewIfNeeded()
    await expect.poll(() => zoomOf(fixed)).toBeCloseTo(0.8)
    await expect.poll(() => shows(fixed, "validate")).toBe(true)
    expect(await shows(fixed, "confirm")).toBe(false)

    // Full screen shows the whole chart, and leaving it returns to the size.
    await fixed.getByRole("button", { name: "Full screen", exact: true }).click()
    await expect.poll(() => shows(fixed, "confirm")).toBe(true)
    await fixed.getByRole("button", { name: "Exit full screen" }).click()
    await expect.poll(() => zoomOf(fixed)).toBeCloseTo(0.8)

    // A step pans to the state it enters, at the same zoom.
    const next = fixed.getByRole("button", { name: "Next step" })
    for (let i = 0; i < 5; i++) await next.click()
    await expect.poll(() => shows(fixed, "confirm")).toBe(true)
    expect(await zoomOf(fixed)).toBeCloseTo(0.8)

    await fixed.evaluate((element) => element.setAttribute("size", "fit"))
    await expect.poll(() => shows(fixed, "validate")).toBe(true)
    await expect.poll(() => shows(fixed, "confirm")).toBe(true)
  })

  test("fits below one percent, and the fit button keeps to it", async ({ page, baseURL }) => {
    // 118px leaves the chart 2px between the toolbars.
    await docsPage(
      page,
      baseURL,
      `<auto-visualizer id="tiny" size="fit" direction="down" style="height: 118px" definition='${JSON.stringify(RAILWAY)}'></auto-visualizer>`
    )
    const chart = page.locator("#tiny")
    await expect.poll(() => zoomOf(chart)).toBeLessThan(0.01)
    await chart.getByRole("button", { name: "Fit to screen" }).click()
    // Past the button's 250ms animation.
    await page.waitForTimeout(400)
    expect(await zoomOf(chart)).toBeLessThan(0.01)
  })

  test("gives every event its own space: no pill covers another pill or a state", async ({ page, baseURL }) => {
    const checkout = {
      id: "checkout",
      initial: "idle",
      states: {
        idle: { on: { ADD_ITEM: { target: "cart" } } },
        cart: { on: { CHECKOUT: { target: "address" }, EMPTY: { target: "idle" } } },
        address: { on: { SUBMIT: { target: "payment" } } },
        payment: { on: { PAID: { target: "confirmed" }, FAIL: { target: "declined" } } },
        declined: { on: { RETRY: { target: "payment" }, CANCEL: { target: "cart" }, REFUND: { target: "refund" } } },
        refund: {},
        confirmed: { type: "final" }
      }
    }
    await docsPage(
      page,
      baseURL,
      `<auto-visualizer id="toggle" style="height: 400px"><script type="application/json">${TOGGLE_JSON}</script></auto-visualizer>
       <auto-visualizer id="checkout" direction="right" style="height: 600px" definition='${JSON.stringify(checkout)}'></auto-visualizer>`
    )
    for (const [id, count] of [
      ["#toggle", 4],
      ["#checkout", 16]
    ] as const) {
      const chart = page.locator(id)
      // Leaf states (a parent's node lets clicks through to what it holds) and every pill.
      const boxes = chart.locator(
        ".react-flow__node:not([style*='pointer-events: none']), .react-flow__edgelabel-renderer button"
      )
      await expect(boxes.first()).toBeVisible()
      const rects = await boxes.evaluateAll((elements) =>
        elements.map((element) => element.getBoundingClientRect().toJSON())
      )
      expect(rects).toHaveLength(count)
      for (const [i, a] of rects.entries())
        for (const b of rects.slice(i + 1))
          expect(
            a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom,
            `${JSON.stringify(a)} overlaps ${JSON.stringify(b)}`
          ).toBe(false)
    }
  })
})
