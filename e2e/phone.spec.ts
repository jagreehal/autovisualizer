import { RAILWAY, shows, zoomOf } from "./docs-page"
import { expect, test } from "./fixtures"

import type { Page } from "@playwright/test"

const PAY = JSON.stringify({
  id: "pay",
  initial: "cart",
  states: {
    cart: {
      on: {
        AUTHENTICATED: {
          target: "paid",
          guard: { type: "customerHasCompletedAuthenticationInTime", params: { name: "Mary  Jane" } }
        },
        PAY: { target: "paid" }
      }
    },
    paid: { type: "final" }
  }
})

/** A docs page as a phone is sent it, laid out at the phone's own width. The chart's script isn't on it yet. */
async function open(page: Page, body: string) {
  await page.route("**/docs-page", (route) =>
    route.fulfill({
      contentType: "text/html",
      body: `<!doctype html><meta name="viewport" content="width=device-width"><link rel="icon" href="data:,">${body}`
    })
  )
  await page.goto("/docs-page")
}
const load = (page: Page) => page.addScriptTag({ type: "module", url: "/embed/embed.js" })

test.use({
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 3,
  hasTouch: true,
  // Firefox has no mobile mode.
  isMobile: async ({ browserName }, use) => use(browserName !== "firefox")
})

test.describe("On a phone", () => {
  test("a tap sends an event, and the key gives a condition its label cuts short", async ({ page }) => {
    await open(page, `<auto-visualizer definition='${PAY}'></auto-visualizer>`)
    await load(page)
    const chart = page.locator("auto-visualizer")
    await expect(chart).toHaveAttribute("data-chart", "ready")

    await chart.getByRole("button", { name: /^Key/ }).tap()
    const condition = chart.getByRole("dialog").locator("dd")
    await expect(condition).toBeVisible()
    expect(await condition.innerText()).toBe('customerHasCompletedAuthenticationInTime {"name":"Mary  Jane"}')
    await page.keyboard.press("Escape")
    await expect(chart.getByRole("dialog")).toBeHidden()

    await chart.getByRole("button", { name: "PAY", exact: true }).tap()
    await expect(chart.getByRole("group", { name: "paid", exact: true })).toHaveAttribute("aria-current", "true")
  })

  test("a tap on a state opens its details, and a tap beside it closes them", async ({ page }) => {
    const details = JSON.stringify({ paid: { took: "340ms" } })
    await open(
      page,
      `<auto-visualizer definition='${PAY}' state-details='${details}'></auto-visualizer><p>After the chart</p>`
    )
    await load(page)
    const chart = page.locator("auto-visualizer")
    await expect(chart).toHaveAttribute("data-chart", "ready")
    await chart.getByRole("group", { name: "paid", exact: true }).tap()
    const box = chart.getByRole("dialog", { name: "paid" })
    await expect(box).toContainText("340ms")
    await expect(box).toBeInViewport({ ratio: 1 })
    await expect(chart.getByRole("group", { name: "paid", exact: true })).toHaveAttribute("aria-current", "true")
    await chart.locator(".react-flow__pane").tap({ position: { x: 8, y: 8 } })
    await expect(box).toBeHidden()

    await chart.getByRole("group", { name: "paid", exact: true }).tap()
    await expect(box).toBeVisible()
    await page.getByText("After the chart").tap()
    await expect(box).toBeHidden()
  })

  test("the key and the paths stay on the screen when the reader has larger text", async ({ page }) => {
    await open(page, `<style>html { font-size: 24px }</style><auto-visualizer definition='${PAY}'></auto-visualizer>`)
    await load(page)
    const chart = page.locator("auto-visualizer")
    await expect(chart).toHaveAttribute("data-chart", "ready")
    for (const name of [/^Key/, /^Paths/]) {
      await chart.getByRole("button", { name }).tap()
      const panel = chart.getByRole("dialog")
      await expect(panel).toBeInViewport({ ratio: 1 })
      expect(await panel.evaluate((element) => element.scrollWidth - element.clientWidth)).toBe(0)
      await page.keyboard.press("Escape")
      await expect(panel).toBeHidden()
    }
  })

  test("a large chart opens readable, and a tap shows the whole of it, inside the page's width", async ({ page }) => {
    await open(page, `<auto-visualizer direction="right" definition='${JSON.stringify(RAILWAY)}'></auto-visualizer>`)
    await load(page)
    const chart = page.locator("auto-visualizer")
    await expect.poll(() => zoomOf(chart)).toBeCloseTo(0.6)
    await chart.getByRole("button", { name: "Fit to screen" }).tap()
    await expect.poll(() => shows(chart, "validate")).toBe(true)
    await expect.poll(() => shows(chart, "confirm")).toBe(true)
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0)
  })

  for (const when of ["after", "while"])
    test(`details that arrive ${when} the chart moves to a state keep that state in the middle`, async ({ page }) => {
      await open(
        page,
        `<auto-visualizer direction="right" style="height: 500px" definition='${JSON.stringify(RAILWAY)}'></auto-visualizer>`
      )
      await load(page)
      const chart = page.locator("auto-visualizer")
      await expect(chart).toHaveAttribute("data-chart", "ready")
      const middle = async () => {
        const canvas = await chart.locator(".react-flow").boundingBox()
        const state = await chart.getByRole("group", { name: "convert", exact: true }).boundingBox()
        if (canvas === null || state === null) return undefined
        return { height: canvas.height, off: Math.abs(state.y + state.height / 2 - canvas.y - canvas.height / 2) }
      }
      const before = (await middle())?.height ?? 0
      await chart.evaluate(async (element: HTMLElement & { send(event: { type: string }): Promise<void> }) => {
        for (let i = 0; i < 3; i++) await element.send({ type: "ok" })
      })
      await page.waitForTimeout(when === "after" ? 500 : 60)
      await chart.evaluate((element) =>
        Object.assign(element, { details: { trace: "4bf92f35", user: "u_1", region: "eu", tries: 2 } })
      )
      await expect.poll(async () => (await middle())?.height).toBeLessThan(before - 40)
      await expect.poll(async () => (await middle())?.off).toBeLessThan(5)
      await expect.poll(() => shows(chart, "convert")).toBe(true)
    })

  test("one finger pans a wide chart sideways, two zoom it from its labels, and one scrolls the page past it", async ({
    page,
    browserName
  }) => {
    test.skip(browserName !== "chromium", "Only Chromium can be sent raw touches")
    const wide = `<auto-visualizer direction="right" style="height: 500px" definition='${JSON.stringify(RAILWAY)}'></auto-visualizer>`
    await open(page, `${wide}<div style="height: 1500px"></div>`)
    await load(page)
    const chart = page.locator("auto-visualizer")
    await expect.poll(() => zoomOf(chart)).toBeCloseTo(0.6)
    const touch = await page.context().newCDPSession(page)
    const swipe = async (at: (t: number) => ReadonlyArray<{ x: number; y: number }>) => {
      const points = (t: number) => at(t).map((point, id) => ({ ...point, id }))
      await touch.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: points(0) })
      for (let i = 1; i <= 10; i++)
        await touch.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: points(i / 10) })
      await touch.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] })
    }
    const view = () =>
      chart.locator(".react-flow__viewport").evaluate((element) => {
        const { e, f } = new DOMMatrix(getComputedStyle(element).transform)
        return { x: Math.round(e), y: Math.round(f) }
      })
    const start = await view()

    await swipe((t) => [{ x: 340 - 200 * t, y: 60 + 40 * t }])
    await expect.poll(async () => (await view()).x).toBeLessThan(start.x - 150)
    expect((await view()).y).toBe(start.y)
    const panned = await view()

    // One quick move is a swipe too.
    await touch.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: 200, y: 60 }] })
    await touch.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: 260, y: 62 }] })
    await touch.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] })
    await expect.poll(async () => (await view()).x).toBeGreaterThan(panned.x + 40)

    // Chromium on Linux spends the first tap after a flick on stopping it, and sends no click.
    await page.touchscreen.tap(200, 350)
    await chart.getByRole("button", { name: "Fit to screen" }).tap()
    await expect.poll(() => shows(chart, "confirm")).toBe(true)
    // The labels are where a finger would find them once the chart has stopped moving.
    await page.waitForTimeout(500)
    const fitted = await zoomOf(chart)
    const middle = async (name: string) => {
      const box = await chart.getByRole("button", { name, exact: true }).first().boundingBox()
      if (box === null) throw new Error(`${name} has no box`)
      return { x: box.x + box.width / 2, y: box.y + box.height / 2 }
    }
    const [ok, err] = [await middle("ok"), await middle("err")]
    await swipe((t) => [
      { x: ok.x, y: ok.y - 60 * t },
      { x: err.x, y: err.y + 60 * t }
    ])
    await expect.poll(() => zoomOf(chart)).toBeGreaterThan(fitted * 1.3)

    const zoomed = await view()
    await swipe((t) => [{ x: 200 - 40 * t, y: 400 - 250 * t }])
    await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(100)
    expect(await view()).toEqual(zoomed)
  })

  for (const width of [320, 390])
    test(`the landing page's header fits ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 844 })
      await page.goto("/")
      const brand = page.locator("header").getByText("Autovisualizer")
      const right = await brand.evaluate((element) => {
        const text = document.createRange()
        text.selectNodeContents(element)
        return text.getBoundingClientRect().right
      })
      const next = await page.getByRole("navigation", { name: "Site" }).boundingBox()
      expect(next?.x).toBeGreaterThan(right + 8)
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0)
    })

  test("the key identifies the destination of each matching shortened condition", async ({ page }) => {
    const definition = JSON.stringify({
      id: "routing",
      initial: "cart",
      states: {
        cart: {
          on: {
            PAY: [
              { target: "paid", guard: { type: "customerHasCompletedAuthenticationByCard" } },
              { target: "review", guard: { type: "customerHasCompletedAuthenticationByBank" } }
            ]
          }
        },
        // Named on the chart by their keys, whatever their ids.
        paid: { id: "settled", type: "final" },
        review: { id: "manual", type: "final" }
      }
    })
    await open(page, `<auto-visualizer definition='${definition}'></auto-visualizer>`)
    await load(page)
    const chart = page.locator("auto-visualizer")
    await expect(chart).toHaveAttribute("data-chart", "ready")
    const branches = chart.getByRole("button", { name: "PAY", exact: true })
    await expect(branches).toHaveCount(2)
    const labels = await branches
      .locator("[data-guard]")
      .evaluateAll((guards) => guards.map((guard) => guard.getAttribute("data-guard")))
    expect(labels).toEqual(["[customerHasComplete…]", "[customerHasComplete…]"])
    await chart.getByRole("button", { name: /^Key/ }).tap()
    const entries = chart.getByRole("dialog").locator("dl > div")
    await expect(entries.filter({ hasText: "customerHasCompletedAuthenticationByCard" }).locator("dt")).toContainText(
      "paid"
    )
    await expect(entries.filter({ hasText: "customerHasCompletedAuthenticationByBank" }).locator("dt")).toContainText(
      "review"
    )
  })

  test("the key says which of two conditions a change adds and which it removes", async ({ page }) => {
    const gated = (type: string) =>
      JSON.stringify({
        id: "gate",
        initial: "cart",
        states: { cart: { on: { PAY: { target: "paid", guard: { type } } } }, paid: { type: "final" } }
      })
    const before = gated("customerHasCompletedAuthenticationByCard")
    const after = gated("customerHasCompletedAuthenticationByBank")
    await open(page, `<auto-visualizer base='${before}' definition='${after}'></auto-visualizer>`)
    await load(page)
    const chart = page.locator("auto-visualizer")
    await expect(chart).toHaveAttribute("data-chart", "ready")
    await chart.getByRole("button", { name: /^Key/ }).tap()
    const entries = chart.getByRole("dialog").locator("dl > div")
    await expect(entries.filter({ hasText: "ByCard" })).toContainText("(removed)")
    await expect(entries.filter({ hasText: "ByBank" })).toContainText("(added)")
  })

  test("the documented height keeps the page still with a paragraph fallback", async ({ page }) => {
    await open(
      page,
      `<style>auto-visualizer { display: flow-root; height: 480px }</style>
      <main style="display: flow-root">
        <auto-visualizer definition='${PAY}'><p>Checkout chart</p></auto-visualizer>
        <p id="below">Below</p>
      </main>`
    )
    const below = () => page.locator("#below").evaluate((element) => element.getBoundingClientRect().top)
    const before = await below()
    await load(page)
    await expect(page.locator("auto-visualizer")).toHaveAttribute("data-chart", "ready")
    expect(await below()).toBe(before)
  })

  test("a paragraph inside an embed with only a height leaves the page still as the chart replaces it", async ({
    page
  }) => {
    await open(
      page,
      `<style>auto-visualizer { height: 300px }</style>
      <main style="display: flow-root"><auto-visualizer src="/held.json"><p>Checkout</p></auto-visualizer><p id="below">Below</p></main>`
    )
    let arrive = () => {}
    const gate = new Promise<void>((resolve) => (arrive = resolve))
    await page.route("**/held.json", async (route) => {
      await gate
      await route.fulfill({ contentType: "application/json", body: PAY })
    })
    await load(page)
    const chart = page.locator("auto-visualizer")
    await expect(chart).toHaveCSS("display", "flow-root")
    const below = () => page.locator("#below").evaluate((element) => element.getBoundingClientRect().top)
    const before = await below()
    arrive()
    await expect(chart).toHaveAttribute("data-chart", "ready")
    expect(await below()).toBe(before)
  })

  test("an embed with a height leaves the page where it was as it loads", async ({ page }) => {
    await open(
      page,
      `<auto-visualizer style="display: flow-root; height: 300px" definition='${PAY}'></auto-visualizer><p id="below">Below</p>`
    )
    const below = () => page.locator("#below").evaluate((element) => element.getBoundingClientRect().top)
    const before = await below()
    // The chart's own code waits, so the page is looked at while it loads as well as after.
    let arrive = () => {}
    const gate = new Promise<void>((resolve) => (arrive = resolve))
    const asked = page.waitForRequest(/assets\/auto-visualizer.*\.js/)
    await page.route(/assets\/auto-visualizer.*\.js/, async (route) => {
      await gate
      await route.continue()
    })
    await load(page)
    await asked
    expect(await below()).toBe(before)
    arrive()
    await expect(page.locator("auto-visualizer")).toHaveAttribute("data-chart", "ready")
    expect(await below()).toBe(before)
  })
})
