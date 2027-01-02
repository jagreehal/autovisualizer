import { installTestModelContext } from "webmcpable/testing/playwright"

import { expect, test } from "./fixtures"
import { docsPage, shows, TOGGLE_JSON } from "./docs-page"

test.describe("<auto-visualizer> on a running machine", () => {
  test("follows the region that moved", async ({ page, baseURL }) => {
    const steps = ["one", "two", "three", "four", "five", "six"]
    const regions = {
      id: "regions",
      type: "parallel",
      states: {
        still: { initial: "waiting", states: { waiting: {} } },
        moving: {
          initial: "one",
          states: Object.fromEntries(
            steps.map((step, i) => [step, steps[i + 1] ? { on: { NEXT: { target: steps[i + 1] } } } : {}])
          )
        }
      }
    }
    await docsPage(
      page,
      baseURL,
      `<div style="width: 600px"><auto-visualizer id="regions" direction="right" size="0.8" style="height: 500px"
         definition='${JSON.stringify(regions)}'
         walkthrough='${JSON.stringify(steps.slice(1).map(() => ({ event: "NEXT" })))}'></auto-visualizer></div>`
    )
    const chart = page.locator("#regions")
    for (const step of steps.slice(1)) {
      await chart.getByRole("button", { name: "Next step" }).click()
      await expect(chart.getByRole("group", { name: step, exact: true })).toHaveAttribute("aria-current", "true")
      await expect.poll(() => shows(chart, step), step).toBe(true)
    }
  })

  test("resumes a persisted snapshot, and says why one doesn't fit", async ({ page, baseURL }) => {
    const ON = JSON.stringify({ status: "active", value: "on", context: {}, children: {}, historyValue: {} })
    const NOWHERE = JSON.stringify({ status: "active", value: "nowhere", context: {}, children: {} })
    await docsPage(
      page,
      baseURL,
      `<auto-visualizer id="resumed" style="height: 300px" snapshot='${ON}'>
         <script type="application/json">${TOGGLE_JSON}</script></auto-visualizer>
       <auto-visualizer id="misfit" style="height: 120px" snapshot='${NOWHERE}'>
         <script type="application/json">${TOGGLE_JSON}</script></auto-visualizer>`
    )
    const chart = page.locator("#resumed")
    await expect(chart.getByRole("group", { name: "on", exact: true })).toHaveAttribute("aria-current", "true")
    await chart.getByRole("button", { name: "TOGGLE" }).and(chart.locator(":enabled")).first().click()
    await expect(chart.getByRole("group", { name: "off", exact: true })).toHaveAttribute("aria-current", "true")
    await expect(page.locator("#misfit").getByRole("alert")).toContainText("The snapshot can't be restored")
  })

  test("draws a run with nothing to say, and keeps a reader's place when a state has no more to say", async ({
    page,
    baseURL
  }) => {
    const json = `<script type="application/json">${TOGGLE_JSON}</script>`
    await docsPage(
      page,
      baseURL,
      `<auto-visualizer id="none" details="null" state-details="null">${json}</auto-visualizer>
       <auto-visualizer id="on" state-details='{"on":null}'>${json}</auto-visualizer>`
    )
    for (const id of ["none", "on"]) await expect(page.locator(`#${id}`)).toHaveAttribute("data-chart", "ready")

    const chart = page.locator("#on")
    const say = (stateDetails: Record<string, Record<string, string>>) =>
      chart.evaluate((element, given) => Object.assign(element, { stateDetails: given }), stateDetails)
    await say({ on: { site: "https://example.com" } })
    const state = chart.getByRole("group", { name: "on", exact: true })
    await state.focus()
    await expect(chart.getByRole("dialog")).toBeVisible()
    await page.keyboard.press("Tab")
    await expect(state).not.toBeFocused()
    await say({})
    await expect(chart.getByRole("dialog")).toHaveCount(0)
    await expect(state).toBeFocused()
  })

  test("lists what the page knows about the run, and keeps it up to date", async ({ page, baseURL }) => {
    await docsPage(
      page,
      baseURL,
      `<auto-visualizer id="order" style="height: 360px" details='{"customer":"ada@example.com"}'>
         <script type="application/json">${TOGGLE_JSON}</script></auto-visualizer>`,
      "<style>auto-visualizer ::part(details) { font-style: italic }</style>"
    )
    const chart = page.locator("#order")
    const details = chart.getByRole("group", { name: "Details" })
    await expect(details).toHaveText("customerada@example.com")
    await expect(details).toHaveCSS("font-style", "italic")
    await chart.getByRole("button", { name: "TOGGLE" }).and(chart.locator(":enabled")).first().click()
    await chart.evaluate((element) =>
      Object.assign(element, {
        details: {
          trace: { text: "4bf92f35", href: "https://traces.example.com/4bf92f35" },
          site: "https://example.com/orders/42",
          span: { text: "00f067aa", href: undefined, label: undefined },
          script: { text: "open", href: "javascript:alert(1)" },
          cart: { items: 2, toString: "shown" },
          region: undefined,
          refund: null
        }
      })
    )
    await expect(details.locator("dt")).toHaveText([
      "trace",
      "site",
      "span",
      "script",
      "text",
      "href",
      "cart",
      "items",
      "toString",
      "refund"
    ])
    await expect(details.locator("dd").nth(2)).toHaveText("00f067aa")
    // Every value starts on the same line down the table.
    const lefts = await details
      .locator("> dl > dd")
      .evaluateAll((values) => values.map((value) => Math.round(value.getBoundingClientRect().left)))
    expect(new Set(lefts).size).toBe(1)
    await expect(details.getByRole("link")).toHaveCount(2)
    await expect(details.getByRole("link", { name: "4bf92f35", exact: true })).toHaveAttribute(
      "href",
      "https://traces.example.com/4bf92f35"
    )
    // The machine is where the reader left it.
    await expect(chart.getByRole("group", { name: "on", exact: true })).toHaveAttribute("aria-current", "true")
    await chart.evaluate((element) => Object.assign(element, { details: { log: "x ".repeat(4000) } }))
    await expect.poll(async () => (await details.boundingBox())?.height).toBeLessThanOrEqual(129)
    // A reader part way down stays there as the run moves on.
    await details.evaluate((element) => (element.scrollTop = 300))
    await chart.evaluate((element) => Object.assign(element, { details: { log: "y ".repeat(4000) } }))
    await expect(details).toContainText("y y")
    expect(await details.evaluate((element) => element.scrollTop)).toBe(300)
    await chart.evaluate((element) => Object.assign(element, { details: {} }))
    await expect(details).toHaveCount(0)
  })

  test("a chart without a height grows with its details", async ({ page, baseURL }) => {
    await docsPage(
      page,
      baseURL,
      `<auto-visualizer id="order" details='{"a":1}'><script type="application/json">${TOGGLE_JSON}</script></auto-visualizer>`
    )
    const chart = page.locator("#order")
    const canvas = async () => Math.round((await chart.locator(".react-flow").boundingBox())?.height ?? 0)
    await expect(chart).toHaveAttribute("data-chart", "ready")
    await expect.poll(canvas).toBeGreaterThanOrEqual(240)
    const before = await canvas()
    // A reader who has moved the chart finds it where they left it.
    const view = () => chart.locator(".react-flow__viewport").evaluate((element) => getComputedStyle(element).transform)
    const pane = await chart.locator(".react-flow").boundingBox()
    if (pane === null) throw new Error("The chart has no box")
    await page.mouse.move(pane.x + 20, pane.y + 60)
    await page.mouse.down()
    await page.mouse.move(pane.x + 90, pane.y + 90, { steps: 5 })
    await page.mouse.up()
    const moved = await view()
    await chart.evaluate((element) => Object.assign(element, { details: { a: 1, b: 2, c: 3 } }))
    await expect(chart.locator("dt")).toHaveCount(3)
    await expect.poll(canvas).toBe(before)
    expect(await view()).toBe(moved)
  })

  test("details that shorten a chart leave it where the reader moved it", async ({ page, baseURL }) => {
    await docsPage(
      page,
      baseURL,
      `<auto-visualizer id="order" direction="right" style="height: 420px" events="TOGGLE">
         <script type="application/json">${TOGGLE_JSON}</script></auto-visualizer>`
    )
    const chart = page.locator("#order")
    await expect(chart.getByRole("group", { name: "on", exact: true })).toHaveAttribute("aria-current", "true")
    const view = () => chart.locator(".react-flow__viewport").evaluate((element) => getComputedStyle(element).transform)
    const pane = await chart.locator(".react-flow").boundingBox()
    if (pane === null) throw new Error("The chart has no box")
    const before = await view()
    // Far enough that the active state is out of sight.
    await page.mouse.move(pane.x + 30, pane.y + 30)
    await page.mouse.down()
    await page.mouse.move(pane.x + pane.width - 20, pane.y + 30, { steps: 8 })
    await page.mouse.up()
    const moved = await view()
    expect(moved).not.toBe(before)
    await expect.poll(() => shows(chart, "on")).toBe(false)
    await chart.evaluate((element) =>
      Object.assign(element, { details: { a: 1, b: 2, c: 3 }, stateDetails: { on: { a: undefined } } })
    )
    await expect
      .poll(async () => (await chart.locator(".react-flow").boundingBox())?.height)
      .toBeLessThan(pane.height - 40)
    await page.waitForTimeout(400)
    expect(await view()).toBe(moved)
    await expect(chart.locator("[data-details]")).toHaveCount(0)
  })

  test("a value copies when the page asks for it", async ({ page, baseURL, context }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"])
    const details = {
      customer: "ada@example.com",
      order: { text: "42", copy: true },
      trace: { text: "4bf9", copy: "4bf92f35" }
    }
    await docsPage(
      page,
      baseURL,
      `<auto-visualizer id="order" details='${JSON.stringify(details)}'>
         <script type="application/json">${TOGGLE_JSON}</script></auto-visualizer>`
    )
    const chart = page.locator("#order")
    await expect(chart.getByRole("button", { name: /^Copy/ })).toHaveCount(2)
    await chart.getByRole("button", { name: "Copy trace" }).click()
    await expect(chart.getByRole("button", { name: "Copied trace" })).toBeVisible()
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe("4bf92f35")
    await chart.getByRole("button", { name: "Copy order" }).click()
    await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe("42")
  })

  test("lists a state's details beside it, by pointer and by keyboard", async ({ page, baseURL }) => {
    const about = { on: { took: "340ms", trace: { text: "4bf92f35", href: "https://traces.example.com/4bf92f35" } } }
    await docsPage(
      page,
      baseURL,
      `<auto-visualizer id="order" direction="right" style="height: 420px" state-details='${JSON.stringify(about)}'>
         <script type="application/json">${TOGGLE_JSON}</script></auto-visualizer>`
    )
    const chart = page.locator("#order")
    const box = chart.getByRole("dialog", { name: "on" })
    const on = chart.getByRole("group", { name: "on", exact: true })
    await expect(chart.locator("[data-details]")).toHaveCount(1)
    await expect(on).toHaveAttribute("aria-description", "took 340ms, trace 4bf92f35")

    await on.hover()
    await expect(box).toContainText("340ms")
    // It follows the run while it is open.
    await chart.evaluate((element) =>
      Object.assign(element, { stateDetails: { on: { took: "350ms", trace: "https://example.com" } } })
    )
    await expect(box).toContainText("350ms")
    // The pointer can cross the gap into it, to use a link, and nothing behind it is clicked.
    const [from, to] = [await on.boundingBox(), await box.getByRole("link").boundingBox()]
    if (from === null || to === null) throw new Error("No box to cross into")
    await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2)
    await page.mouse.move(to.x + 10, to.y + to.height / 2, { steps: 25 })
    await page.waitForTimeout(500)
    await expect(box).toBeVisible()
    await box.getByText("350ms").click()
    await expect(on).not.toHaveAttribute("aria-current", "true")
    await page.mouse.move(2, 2)
    await expect(box).toBeHidden()

    // However much there is, the box stays small, and its name stays as the rest scrolls.
    const many = Object.fromEntries(Array.from({ length: 40 }, (_, i) => [`value ${i}`, i]))
    await chart.evaluate((element, on) => Object.assign(element, { stateDetails: { on } }), many)
    await on.hover()
    await expect(box).toBeVisible()
    await expect.poll(async () => (await box.boundingBox())?.height).toBeLessThanOrEqual(241)
    await box.getByText("value 39").scrollIntoViewIfNeeded()
    await expect(box.getByText("value 39")).toBeInViewport()
    await expect(box.getByText("on", { exact: true })).toBeInViewport()
    await page.mouse.move(2, 2)
    await expect(box).toBeHidden()

    await chart.evaluate((element) =>
      Object.assign(element, { stateDetails: { on: { trace: "https://example.com" } } })
    )
    await chart.getByRole("group", { name: "off", exact: true }).focus()
    // Nothing is below it: the toolbar isn't a state to move to.
    await page.keyboard.press("ArrowDown")
    await expect(chart.getByRole("group", { name: "off", exact: true })).toBeFocused()
    await page.keyboard.press("ArrowRight")
    await expect(box).toBeVisible()
    // Tab goes into the box and on to its link; Escape goes back to the state.
    await page.keyboard.press("Tab")
    await page.keyboard.press("Tab")
    await expect(box.getByRole("link")).toBeFocused()
    await page.waitForTimeout(300)
    await expect(box).toBeVisible()
    await page.keyboard.press("Escape")
    await expect(box).toBeHidden()
    await expect(on).toBeFocused()

    // Chosen, it stays until a click elsewhere.
    await page.keyboard.press("Enter")
    await expect(on).toHaveAttribute("aria-current", "true")
    await expect(box).toBeVisible()
    await page.mouse.click(600, 600)
    await expect(box).toBeHidden()
  })

  interface Following extends HTMLElement {
    follow(actor: {
      getPersistedSnapshot(): object
      subscribe(listener: () => void): { unsubscribe(): void }
      send(event: { type: string }): void
    }): () => void
  }

  test("a live chart follows snapshots from the page, and hands clicked events back", async ({ page, baseURL }) => {
    const at = (value: string) => ({ status: "active", value, context: {}, children: {}, historyValue: {} })
    await docsPage(
      page,
      baseURL,
      `<auto-visualizer id="tracked" live style="height: 300px" snapshot='${JSON.stringify(at("off"))}'>
         <script type="application/json">${TOGGLE_JSON}</script></auto-visualizer>`
    )
    const chart = page.locator("#tracked")
    const state = (name: string) => chart.getByRole("group", { name, exact: true })
    await expect(state("off")).toHaveAttribute("aria-current", "true")
    await expect(chart.getByRole("status")).toHaveText("Live")
    // The machine is the page's: there is nothing here to rewind.
    await expect(chart.getByRole("button", { name: /^(Reset|Undo)/ })).toHaveCount(0)
    // The same canvas shows the next snapshot: the chart isn't loaded or laid out again.
    await chart.locator(".react-flow").evaluate((canvas) => canvas.setAttribute("data-kept", ""))

    // A click doesn't move a live chart; it asks the page to send the event.
    await page.evaluate(() => {
      const element = document.querySelector("#tracked")
      element?.addEventListener("send", (event) => {
        if (event instanceof CustomEvent) document.body.dataset["sent"] = JSON.stringify(event.detail)
      })
    })
    await chart.getByRole("button", { name: "TOGGLE" }).and(chart.locator(":enabled")).first().click()
    await expect(page.locator("body")).toHaveAttribute("data-sent", '{"type":"TOGGLE"}')
    await expect(state("off")).toHaveAttribute("aria-current", "true")

    // The real machine moved: the page says where to, and the chart shows the transition it took.
    await page.evaluate((snapshot) => Object.assign(document.querySelector("#tracked") ?? {}, { snapshot }), at("on"))
    await expect(state("on")).toHaveAttribute("aria-current", "true")
    await expect(chart.locator(".sc-travel")).toHaveCount(1)
    await expect(chart.locator(".react-flow[data-kept]")).toHaveCount(1)
    await expect(chart.getByRole("alert")).toHaveCount(0)
  })

  test("element.follow(actor) keeps a chart on a running actor, both ways", async ({ page, baseURL }) => {
    await docsPage(
      page,
      baseURL,
      `<auto-visualizer id="followed" style="height: 300px">
         <script type="application/json">${TOGGLE_JSON}</script></auto-visualizer>`
    )
    const chart = page.locator("#followed")
    const state = (name: string) => chart.getByRole("group", { name, exact: true })
    await expect(state("off")).toHaveAttribute("aria-current", "true")
    // Anything with an actor's three methods can be followed: here, a two-state stand-in.
    await chart.evaluate((element: Following) => {
      const listeners = new Set<() => void>()
      let value = "on"
      element.follow({
        getPersistedSnapshot: () => ({ status: "active", value, context: {}, children: {}, historyValue: {} }),
        subscribe(listener) {
          listeners.add(listener)
          return { unsubscribe: () => void listeners.delete(listener) }
        },
        send() {
          value = value === "on" ? "off" : "on"
          for (const listener of listeners) listener()
        }
      })
    })
    await expect(state("on")).toHaveAttribute("aria-current", "true")
    await chart.getByRole("button", { name: "TOGGLE" }).and(chart.locator(":enabled")).first().click()
    await expect(state("off")).toHaveAttribute("aria-current", "true")
  })

  for (const api of ["toolManager", "modelContext"])
    test(`a chart with tools is offered to the browser's agent through ${api}, to read and to step`, async ({
      page,
      baseURL
    }) => {
      const agent = await installTestModelContext(page)
      if (api === "modelContext") await page.addInitScript(() => Reflect.deleteProperty(window, "toolManager"))
      const definition = JSON.stringify({
        id: "toggle",
        initial: "off",
        states: {
          off: { on: { TOGGLE: { target: "on", description: "Press the switch" } } },
          on: { on: { TOGGLE: { target: "off" } } }
        }
      })
      await docsPage(
        page,
        baseURL,
        `<auto-visualizer id="lamp" tools style="height: 300px"><script type="application/json">${definition}</script></auto-visualizer>
         <auto-visualizer id="quiet" style="height: 300px"><script type="application/json">${definition}</script></auto-visualizer>`
      )
      expect(await page.evaluate(() => "toolManager" in window)).toBe(api === "toolManager")
      const chart = page.locator("#lamp")
      const state = (name: string) => chart.getByRole("group", { name, exact: true })
      await expect(state("off")).toHaveAttribute("aria-current", "true")
      // Only the chart that asked is offered.
      const names = async () => (await agent.getTools()).map((tool) => tool.name)
      await expect.poll(names).toEqual(["statechart-lamp-read", "statechart-lamp-send"])

      const run = async (name: string, input = {}) => JSON.parse(await agent.callTool(name, input))
      expect(await run("statechart-lamp-read")).toMatchObject({
        active: ["toggle", "toggle.off"],
        accepts: ["TOGGLE"],
        transitions: [{ event: "TOGGLE", description: "Press the switch" }, { event: "TOGGLE" }]
      })
      expect(await agent.callTool("statechart-lamp-send", {})).toContain("event")
      expect(await run("statechart-lamp-send", { event: "TOGGLE" })).toMatchObject({
        handled: true,
        active: ["toggle", "toggle.on"]
      })
      // The reader sees what the agent did.
      await expect(state("on")).toHaveAttribute("aria-current", "true")
      expect(await run("statechart-lamp-send", { event: { type: "TOGGLE", by: "agent" } })).toMatchObject({
        active: ["toggle", "toggle.off"]
      })

      // A chart that leaves the page takes its tools with it.
      await chart.evaluate((element) => element.remove())
      await expect.poll(names).toEqual([])
    })
})
