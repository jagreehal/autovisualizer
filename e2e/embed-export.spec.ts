import { expect, test } from "./fixtures"
import { docsPage, TOGGLE_JSON } from "./docs-page"

/** The element once its chart has loaded: the method a docs build calls from a headless browser. */
type Exporting = HTMLElement & {
  toAnimatedSvg(options: { title: string; direction?: "right" | "down" }): Promise<string>
}

test.describe("<auto-visualizer> links and SVG export", () => {
  test("follows a deep link to a step on the page already showing it", async ({ page, baseURL }) => {
    await docsPage(
      page,
      baseURL,
      `<auto-visualizer id="walk" style="height: 300px" walkthrough='[{"event":"TOGGLE","note":"on"},{"event":"TOGGLE","note":"off again"}]'>
         <script type="application/json">${TOGGLE_JSON}</script></auto-visualizer>`
    )
    const bar = page.locator("#walk").getByRole("group", { name: "Walkthrough" })
    await expect(bar).toContainText("0/2")
    await page.evaluate(() => (location.hash = "#walk/2"))
    await expect(bar).toContainText("2/2")
    await expect(bar).toContainText("off again")
  })

  test("exports its walkthrough as an animated SVG", async ({ page, baseURL }) => {
    await docsPage(
      page,
      baseURL,
      `<auto-visualizer id="walk" style="height: 300px" walkthrough='[{"event":"TOGGLE","note":"switch it on"}]'>
         <script type="application/json">${TOGGLE_JSON}</script></auto-visualizer>`
    )
    const chart = page.locator("#walk")
    await expect(chart.getByRole("group", { name: "off", exact: true })).toHaveAttribute("aria-current", "true")
    await chart.getByRole("group", { name: "Walkthrough" }).getByRole("button", { name: "Next step" }).click()
    const svg = await chart.evaluate((element: Exporting) =>
      element.toAnimatedSvg({ title: "Toggle", direction: "down" })
    )
    expect(svg).toMatch(/^<svg/)
    expect(svg).toContain("Step 1 of 2: start")
    expect(svg).toContain("Step 2 of 2: TOGGLE: switch it on")
    expect(svg).not.toContain("<script")
    // The machine's name sits above its states, not over the first one (top to bottom puts a state at the top).
    const name = /<text x="[\d.-]+" y="([\d.-]+)"[^>]*>toggle<\/text>/.exec(svg)
    const stateTops = [...svg.matchAll(/<rect x="[\d.-]+" y="([\d.-]+)"[^>]*fill="var\(--sc-node\)"/g)].map((m) =>
      Number(m[1])
    )
    expect(name, "the machine's name").not.toBeNull()
    expect(stateTops).toHaveLength(2)
    expect(Math.min(...stateTops)).toBeGreaterThan(Number(name?.[1]) + 8)
    // The chart is back on the step it showed.
    await expect(chart.getByRole("group", { name: "on", exact: true })).toHaveAttribute("aria-current", "true")
  })

  test("export keeps a state reached by clicking, and rejects an event the machine doesn't accept", async ({
    page,
    baseURL
  }) => {
    await docsPage(
      page,
      baseURL,
      `<auto-visualizer id="clicked" style="height: 300px" walkthrough='[{"event":"TOGGLE"}]'>
         <script type="application/json">${TOGGLE_JSON}</script></auto-visualizer>
       <auto-visualizer id="bad" style="height: 300px" walkthrough='[{"event":"NO_SUCH_EVENT"}]'>
         <script type="application/json">${TOGGLE_JSON}</script></auto-visualizer>`
    )
    const chart = page.locator("#clicked")
    const on = chart.getByRole("group", { name: "on", exact: true })
    // Reach "on" by clicking, with the walkthrough still at step 0.
    await chart.getByRole("button", { name: "TOGGLE" }).and(chart.locator(":enabled")).first().click()
    await expect(on).toHaveAttribute("aria-current", "true")
    await chart.evaluate((element: Exporting) => element.toAnimatedSvg({ title: "Toggle" }))
    await expect(on).toHaveAttribute("aria-current", "true")

    const bad = page.locator("#bad")
    await expect(bad.getByRole("group", { name: "off", exact: true })).toHaveAttribute("aria-current", "true")
    const failure = await bad.evaluate((element: Exporting) =>
      element.toAnimatedSvg({ title: "Bad" }).then(
        () => "exported",
        (cause: unknown) => String(cause)
      )
    )
    expect(failure).toContain(`"NO_SUCH_EVENT" isn't accepted in state "off"`)
  })

  test("exports the page's colours as they are, with no page to read them from", async ({ page, baseURL }) => {
    await docsPage(
      page,
      baseURL,
      `<style>:root { --brand: rebeccapurple }</style>
       <auto-visualizer id="branded" style="height: 300px" colors='{"on":"var(--brand)"}'>
         <script type="application/json">${TOGGLE_JSON}</script></auto-visualizer>`
    )
    const chart = page.locator("#branded")
    await expect(chart.getByRole("group", { name: "off", exact: true })).toBeVisible()
    const svg = await chart.evaluate((element: Exporting) => element.toAnimatedSvg({ title: "Toggle" }))
    expect(svg).toContain("color-mix(in oklab, rgb(102, 51, 153) 18%")
    expect(svg).not.toContain("--brand")
  })

  test("a click queued during an export meets the state the chart shows", async ({ page, baseURL }) => {
    // One-way: a click meant for the shown "closed" would be rejected if it ran in the export's final "open". Code,
    // not a definition: the worker's round trips keep the export in the queue while the click arrives.
    const DOOR = `import { createMachine } from "xstate"
export const door = createMachine({ id: "door", initial: "closed", states: { closed: { on: { OPEN: { target: "open" } } }, open: {} } })`
    await docsPage(
      page,
      baseURL,
      `<auto-visualizer id="door" style="height: 300px" walkthrough='[{"event":"OPEN"}]'>
         <script type="text/typescript">${DOOR}</script></auto-visualizer>`
    )
    const chart = page.locator("#door")
    await expect(chart.getByRole("group", { name: "closed", exact: true })).toHaveAttribute("aria-current", "true")
    const open = await chart
      .getByRole("button", { name: "OPEN" })
      .and(chart.locator(":enabled"))
      .first()
      .elementHandle()
    // Click once the export holds the queue (it joins after one await), so the click queues behind it.
    await chart.evaluate(async (element: Exporting, button) => {
      const exported = element.toAnimatedSvg({ title: "Door" })
      await new Promise((resolve) => setTimeout(resolve, 0))
      button?.dispatchEvent(new MouseEvent("click", { bubbles: true }))
      await exported
    }, open)
    await expect(chart.getByRole("group", { name: "open", exact: true })).toHaveAttribute("aria-current", "true")
  })
})
