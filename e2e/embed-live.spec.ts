import { expect, test } from "./fixtures"
import { docsPage, shows, TOGGLE_JSON } from "./docs-page"

interface Offered {
  name: string
  signal: AbortSignal
  execute(input: { event?: string }): Promise<object>
}
declare global {
  interface Window {
    /** What the stand-in for WebMCP has been given. */
    offered: Array<Offered>
  }
}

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

  test("a chart with tools is offered to the browser's agent, to read and to step", async ({ page, baseURL }) => {
    // A stand-in for WebMCP's window.toolManager, which keeps what the page registers.
    await page.addInitScript(() => {
      const registered: Array<Offered> = []
      Object.assign(window, {
        offered: registered,
        toolManager: {
          registerTool: async (tool: Offered) => {
            registered.push(tool)
            tool.signal.addEventListener("abort", () => registered.splice(registered.indexOf(tool), 1))
          }
        }
      })
    })
    await docsPage(
      page,
      baseURL,
      `<auto-visualizer id="lamp" tools style="height: 300px"><script type="application/json">${TOGGLE_JSON}</script></auto-visualizer>
       <auto-visualizer id="quiet" style="height: 300px"><script type="application/json">${TOGGLE_JSON}</script></auto-visualizer>`
    )
    const chart = page.locator("#lamp")
    const state = (name: string) => chart.getByRole("group", { name, exact: true })
    await expect(state("off")).toHaveAttribute("aria-current", "true")
    // Only the chart that asked is offered.
    await expect
      .poll(() => page.evaluate(() => window.offered.map((tool) => tool.name)))
      .toEqual(["statechart-lamp-read", "statechart-lamp-send"])

    const run = (name: string, input: { event?: string }) =>
      page.evaluate(([tool, given]) => window.offered.find((offered) => offered.name === tool)?.execute(given), [
        name,
        input
      ] as const)
    expect(await run("statechart-lamp-read", {})).toMatchObject({
      active: ["toggle", "toggle.off"],
      accepts: ["TOGGLE"]
    })
    expect(await run("statechart-lamp-send", { event: "TOGGLE" })).toMatchObject({
      handled: true,
      active: ["toggle", "toggle.on"]
    })
    // The reader sees what the agent did.
    await expect(state("on")).toHaveAttribute("aria-current", "true")

    // A chart that leaves the page takes its tools with it.
    await chart.evaluate((element) => element.remove())
    await expect.poll(() => page.evaluate(() => window.offered.length)).toBe(0)
  })
})
