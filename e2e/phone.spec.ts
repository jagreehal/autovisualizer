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
