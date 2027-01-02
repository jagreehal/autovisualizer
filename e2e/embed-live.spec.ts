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
