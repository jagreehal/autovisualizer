import { expect, test } from "./fixtures"

import { embedSnippet } from "../src/app/embed"

import type { Page } from "@playwright/test"

const TOGGLE = JSON.stringify({
  id: "toggle",
  initial: "off",
  states: { off: { on: { TOGGLE: { target: "on" } } }, on: { on: { TOGGLE: { target: "off" } } } }
})

/** A page with the embed on it, and `body` as its HTML. `script` runs as the page's own first script would. */
async function pageWith(page: Page, baseURL: string | undefined, body: string) {
  // The page is a JSON file, which has no icon of its own to give the browser.
  await page.route("**/favicon.ico", (route) => route.fulfill({ status: 204 }))
  await page.goto(`${baseURL}/embed/custom-elements.json`)
  await page.evaluate(
    ([html, embed]) => {
      document.body.innerHTML = html
      const script = document.createElement("script")
      script.type = "module"
      script.src = embed
      // Until it has run, the tag has no methods for a test to call.
      const ran = new Promise((resolve) => ["load", "error"].forEach((end) => script.addEventListener(end, resolve)))
      document.head.append(script)
      return ran.then(() => undefined)
    },
    [body, `${baseURL}/embed/embed.js`] as const
  )
}

test.describe("The element's lifecycle", () => {
  test("copied walkthroughs of two versions of the same machine keep their own definitions", async ({
    page,
    baseURL
  }) => {
    const snippet = (initial: string) =>
      embedSnippet(
        JSON.stringify({
          id: "checkout",
          initial,
          states: {
            [initial]: { on: { PAY: { target: "paid" } } },
            paid: { type: "final" }
          }
        }),
        ['{"type":"PAY"}'],
        300
      )
    await pageWith(page, baseURL, snippet("cart") + snippet("review"))
    const charts = page.locator("auto-visualizer")
    await expect(charts).toHaveCount(2)
    const active = await charts.evaluateAll((elements: Array<HTMLElementTagNameMap["auto-visualizer"]>) =>
      Promise.all(elements.map(async (element) => (await element.whenReady()).active))
    )
    expect(active[0]).toContain("checkout.cart")
    expect(active[1]).toContain("checkout.review")
  })

  test("whenReady immediately after replacing the definition waits for the new machine", async ({ page, baseURL }) => {
    await pageWith(page, baseURL, `<auto-visualizer id="chart" definition='${TOGGLE}'></auto-visualizer>`)
    const chart = page.locator("#chart")
    await expect(chart).toHaveAttribute("data-chart", "ready")

    const machine = await chart.evaluate(async (element: HTMLElementTagNameMap["auto-visualizer"]) => {
      element.setAttribute("definition", JSON.stringify({ id: "door", initial: "closed", states: { closed: {} } }))
      return (await element.whenReady()).machine
    })

    expect(machine).toBe("door")
  })

  test("whenReady resolves after adding a comparison to a drawn chart", async ({ page, baseURL }) => {
    await pageWith(
      page,
      baseURL,
      `<auto-visualizer id="chart" code='import { createMachine } from "xstate"; createMachine(${TOGGLE})'></auto-visualizer>`
    )
    const chart = page.locator("#chart")
    await expect(chart).toHaveAttribute("data-chart", "ready")
    await chart.evaluate((element: HTMLElementTagNameMap["auto-visualizer"]) => {
      const observer = new MutationObserver(() => {
        if (element.dataset["chart"] !== "loading") return
        observer.disconnect()
        void element.whenReady().then(({ machine }) => {
          element.setAttribute("data-comparison-ready", machine)
        })
      })
      observer.observe(element, { attributes: true, attributeFilter: ["data-chart"] })
      element.setAttribute("base", JSON.stringify({ id: "toggle", initial: "off", states: { off: {} } }))
    })
    await expect(chart).toHaveAttribute("data-chart", "ready")
    await expect(chart).toHaveAttribute("data-comparison-ready", "toggle")
  })

  test("has its methods the moment the import returns, as an app that bundles the package needs", async ({
    page,
    baseURL
  }) => {
    await page.route("**/favicon.ico", (route) => route.fulfill({ status: 204 }))
    await page.goto(`${baseURL}/embed/custom-elements.json`)
    await page.evaluate(
      ([definition, embed]) => {
        document.body.innerHTML = `<auto-visualizer id="chart" definition='${definition}'></auto-visualizer>`
        const script = document.createElement("script")
        script.type = "module"
        // The importing module runs in the same breath as embed.js: nothing may be left for the next tick.
        script.textContent = `import "${embed}"
          document.querySelector("#chart").whenReady().then((state) => { document.title = state.machine })`
        document.head.append(script)
      },
      [TOGGLE, `${baseURL}/embed/embed.js`] as const
    )
    await expect(page).toHaveTitle("toggle")
  })

  test("is ready once it is painted, so a contrast check made at once sees the chart", async ({ page, baseURL }) => {
    await pageWith(
      page,
      baseURL,
      `<auto-visualizer id="chart" theme="light" style="--autoviz-edge: #d9dedc"><script type="application/json">${TOGGLE}</script></auto-visualizer>`
    )
    const at = await page.locator("#chart").evaluate(async (element: HTMLElementTagNameMap["auto-visualizer"]) => {
      const look = () => ({
        marks: element.checkContrast("all").length,
        weak: element.checkContrast().length,
        height: element.offsetHeight
      })
      await element.whenReady()
      const first = look()
      await new Promise((resolve) => setTimeout(resolve, 500))
      return { first, later: look() }
    })
    expect(at.first).toEqual(at.later)
    expect(at.first.weak).toBeGreaterThan(0)
  })

  test("says it is loading, then ready, and can be driven from the page's script", async ({ page, baseURL }) => {
    // The chart's code waits until the page is listening, however slow the machine running this is.
    let listening = () => {}
    const gate = new Promise<void>((resolve) => (listening = resolve))
    await page.route(/assets\/auto-visualizer.*\.js/, async (route) => {
      await gate
      await route.continue()
    })
    await pageWith(
      page,
      baseURL,
      `<auto-visualizer id="chart"><script type="application/json">${TOGGLE}</script></auto-visualizer>`
    )
    const chart = page.locator("#chart")
    // Before the chart's code arrives the tag itself says what is coming.
    await expect
      .poll(() => chart.evaluate((element) => getComputedStyle(element, "::before").content))
      .toContain("Loading statechart")

    const driven = chart.evaluate(async (element: HTMLElementTagNameMap["auto-visualizer"]) => {
      const seen: Array<string> = []
      element.addEventListener("chart-ready", () => seen.push("ready"))
      element.addEventListener("chart-change", (event) => seen.push(`change:${event.detail.active.at(-1)}`))
      // Called at once, as a page's first script would: both wait for the chart.
      const state = await element.whenReady()
      const changed = new Promise((resolve) => element.addEventListener("chart-change", resolve, { once: true }))
      const sent = await element.send("TOGGLE")
      await changed
      const missed = await element.send("NOPE")
      const back = await element.reset()
      return { state, sent, missed: missed.handled, back: back.active, seen, attribute: element.dataset["chart"] }
    })
    listening()
    const ready = await driven
    expect(ready.state).toEqual({
      machine: "toggle",
      active: ["toggle", "toggle.off"],
      accepts: ["TOGGLE"],
      context: {},
      done: false
    })
    expect(ready.sent).toMatchObject({ active: ["toggle", "toggle.on"], handled: true })
    expect(ready.missed).toBe(false)
    expect(ready.back).toEqual(["toggle", "toggle.off"])
    expect(ready.seen[0]).toBe("ready")
    expect(ready.seen).toContain("change:toggle.on")
    expect(ready.attribute).toBe("ready")
    await expect.poll(() => chart.evaluate((element) => getComputedStyle(element, "::before").content)).toBe("none")
  })

  test("unsubscribes from the followed actor when the chart is removed", async ({ page, baseURL }) => {
    await pageWith(page, baseURL, `<auto-visualizer id="chart" definition='${TOGGLE}'></auto-visualizer>`)
    const chart = page.locator("#chart")
    await chart.evaluate(async (element: HTMLElementTagNameMap["auto-visualizer"]) => {
      await element.whenReady()
      element.follow({
        getPersistedSnapshot: () => ({ status: "active", value: "off", context: {}, children: {}, historyValue: {} }),
        subscribe: () => {
          document.title = "subscribed"
          return {
            unsubscribe: () => {
              document.title = "unsubscribed"
            }
          }
        },
        send: () => {}
      })
      // Moved, it follows on.
      document.body.append(document.createElement("section"))
      document.querySelector("section")?.append(element)
      await element.whenReady()
    })
    await expect(page).toHaveTitle("subscribed")
    await chart.evaluate((element) => element.remove())
    await expect(page).toHaveTitle("unsubscribed")
  })

  test("describes the chart in words, and says each move to a screen reader", async ({ page, baseURL }) => {
    await pageWith(
      page,
      baseURL,
      `<auto-visualizer id="chart"><script type="application/json">${TOGGLE}</script></auto-visualizer>`
    )
    const chart = page.locator("#chart")
    const figure = chart.getByRole("figure", { name: "Statechart of toggle" })
    await expect(figure).toBeVisible()
    await expect(figure).toHaveAccessibleDescription(/2 states and 2 transitions\. It starts in off\./)
    expect(await chart.evaluate((element: HTMLElementTagNameMap["auto-visualizer"]) => element.describe())).toContain(
      "off: TOGGLE goes to on."
    )
    await chart
      .getByRole("button", { name: /TOGGLE/ })
      .first()
      .click()
    await expect(chart.getByText("Now in on.")).toBeAttached()
  })

  test("says its own words in the page's language", async ({ page, baseURL }) => {
    const labels = JSON.stringify({
      chart: "Diagramme de {machine}",
      next: "Étape suivante",
      moved: "Maintenant dans {states}."
    })
    await pageWith(
      page,
      baseURL,
      `<auto-visualizer id="chart" labels='${labels}' walkthrough='[{"event":"TOGGLE"}]'><script type="application/json">${TOGGLE}</script></auto-visualizer>
       <auto-visualizer id="plain" labels='${labels}'><script type="application/json">${TOGGLE}</script></auto-visualizer>`
    )
    await expect(page.locator("#chart").getByRole("figure", { name: "Diagramme de toggle" })).toBeVisible()
    await expect(page.locator("#chart").getByRole("button", { name: "Étape suivante" })).toBeVisible()
    const plain = page.locator("#plain")
    await plain.scrollIntoViewIfNeeded()
    await plain
      .getByRole("button", { name: /TOGGLE/ })
      .first()
      .click()
    await expect(plain.getByText("Maintenant dans on.")).toBeAttached()
  })

  test("reports an error as an event, an attribute and a rejected whenReady", async ({ page, baseURL }) => {
    await pageWith(
      page,
      baseURL,
      `<auto-visualizer id="chart" definition='{"id":"x","initial":"gone","states":{}}'></auto-visualizer>`
    )
    const chart = page.locator("#chart")
    const message = await chart.evaluate((element: HTMLElementTagNameMap["auto-visualizer"]) =>
      element.whenReady().then(
        () => "drew",
        (error: Error) => error.message
      )
    )
    await expect(chart.getByRole("alert")).toHaveText(message)
    await expect(chart).toHaveAttribute("data-chart", "error")
  })

  test("shows what the page wrote inside the tag until the chart draws", async ({ page, baseURL }) => {
    await pageWith(
      page,
      baseURL,
      `<div style="height: 200vh"></div>
       <auto-visualizer id="chart"><p id="fallback">A toggle: off and on.</p><script type="application/json">${TOGGLE}</script></auto-visualizer>`
    )
    // Below the fold the chart hasn't loaded: the page's own words stand in, with no loading line over them.
    const fallback = page.locator("#fallback")
    await expect(fallback).toBeVisible()
    const chart = page.locator("#chart")
    expect(await chart.evaluate((element) => getComputedStyle(element, "::before").content)).toBe("none")
    await chart.scrollIntoViewIfNeeded()
    await expect(chart.getByRole("figure")).toBeVisible()
    await expect(fallback).toBeHidden()
  })

  test("takes the high-contrast look when the reader asks for more contrast", async ({ page, baseURL }) => {
    await page.emulateMedia({ contrast: "more" })
    await pageWith(
      page,
      baseURL,
      `<auto-visualizer id="asked"><script type="application/json">${TOGGLE}</script></auto-visualizer>
       <auto-visualizer id="chosen" preset="paper"><script type="application/json">${TOGGLE}</script></auto-visualizer>`
    )
    await expect(page.locator("#asked").getByRole("figure")).toHaveAttribute("data-preset", "contrast")
    await page.locator("#chosen").scrollIntoViewIfNeeded()
    await expect(page.locator("#chosen").getByRole("figure")).toHaveAttribute("data-preset", "paper")
  })

  test("draws in the system's colours when colours are forced", async ({ page, baseURL }) => {
    await page.emulateMedia({ forcedColors: "active" })
    await pageWith(
      page,
      baseURL,
      `<auto-visualizer id="chart" preset="rose"><script type="application/json">${TOGGLE}</script></auto-visualizer>`
    )
    const chart = page.locator("#chart")
    const figure = chart.getByRole("figure")
    await expect(figure).toBeVisible()
    const colors = await figure.evaluate((element) => {
      const style = getComputedStyle(element)
      return [style.getPropertyValue("--sc-edge"), style.getPropertyValue("--sc-active")]
    })
    expect(colors).toEqual(["CanvasText", "Highlight"])

    // The active state keeps its outline while it has the keyboard's focus.
    const off = chart.getByRole("group", { name: "off", exact: true })
    await off.focus()
    await page.keyboard.press("Shift")
    await expect(chart.locator("[data-ring]")).toHaveCSS("outline-width", "4px")
  })

  test("marks the active state with one outline, and keeps it solid when the state is chosen", async ({
    page,
    baseURL
  }) => {
    const machine = (tags: ReadonlyArray<string>) =>
      JSON.stringify({ id: "pay", initial: "cart", states: { cart: { tags } } })
    await pageWith(
      page,
      baseURL,
      `<auto-visualizer id="plain" definition='${machine([])}'></auto-visualizer>
       <auto-visualizer id="coloured" definition='${machine(["color:#2f7fd1"])}'></auto-visualizer>
       <auto-visualizer id="finished" definition='{"id":"pay","initial":"cart","states":{"cart":{"type":"final"}}}'></auto-visualizer>`
    )
    const cart = (id: string) => page.locator(`#${id}`).getByRole("group", { name: "cart", exact: true })
    const ring = (id: string) => page.locator(`#${id} [data-ring]`)
    await expect(ring("plain")).toHaveCSS("outline-width", "4px")
    // A final's fill and icon say what it is, so the outline says it is active.
    await expect(ring("finished")).toHaveCSS("outline-width", "4px")
    const accent = await ring("finished").evaluate((mark) => getComputedStyle(mark).outlineColor)
    await expect(cart("finished")).toHaveCSS("border-top-color", accent)
    // The page shows between the state's own colour and the ring.
    await expect(ring("coloured")).toHaveCSS("outline-width", "3px")
    await expect(ring("coloured")).toHaveCSS("outline-offset", /^1(\.5)?px$/)

    // The start arrow's tip meets the ring, 4.5px out.
    const gap = await cart("coloured").evaluate((state) => {
      const tip = state.querySelector('[aria-label="initial state"] path:last-child')
      if (!(tip instanceof SVGGraphicsElement)) return undefined
      const { x, width } = tip.getBBox()
      const at = new DOMPoint(x + width, 0).matrixTransform(tip.getScreenCTM() ?? undefined)
      return (state.getBoundingClientRect().left - at.x) / (tip.getScreenCTM()?.a ?? 1)
    })
    // A 1.5px border is drawn 1px wide on a screen with one pixel to the px.
    expect(Math.abs((gap ?? NaN) - 4.5)).toBeLessThan(0.6)

    await cart("plain").click()
    await expect(cart("plain")).toHaveCSS("outline-style", "dashed")
    await expect(ring("plain")).toHaveCSS("outline-width", "4px")
  })
})
