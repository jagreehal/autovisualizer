import { expect, test } from "./fixtures"
import { docsPage } from "./docs-page"

/** The element once its chart has loaded: the method a docs build calls from a headless browser. */
type Exporting = HTMLElement & {
  toAnimatedSvg(options: { title: string; direction?: "right" | "down" }): Promise<string>
}

test.describe("<auto-visualizer> themes", () => {
  test("a page themes a chart from a few properties, with both schemes in one value", async ({ page, baseURL }) => {
    await docsPage(
      page,
      baseURL,
      `<auto-visualizer id="themed" theme="dark" style="height: 300px" src="/toggle.machine.json"></auto-visualizer>`,
      `<style>auto-visualizer {
         --autoviz-active: light-dark(rgb(0, 100, 0), rgb(0, 255, 0));
         --autoviz-node-border: rgb(1, 2, 3);
         --autoviz-radius: 2px;
         --autoviz-event-radius: 17px;
         --autoviz-font: Georgia, serif;
         --autoviz-border: rgb(4, 5, 6);
       }</style>`
    )
    const chart = page.locator("#themed")
    // theme="dark" picks the dark half, whatever the reader's system says.
    await expect(chart.getByRole("group", { name: "off", exact: true })).toHaveCSS("border-color", "rgb(0, 255, 0)")
    const on = chart.getByRole("group", { name: "on", exact: true })
    await expect(on).toHaveCSS("border-color", "rgb(1, 2, 3)")
    await expect(on).toHaveCSS("border-radius", "2px")
    await expect(chart.getByRole("button", { name: "TOGGLE", exact: true }).first()).toHaveCSS("border-radius", "17px")

    await expect(on).toHaveCSS("font-family", "Georgia, serif")
    // The toolbars take shadcn's token names.
    await expect(chart.getByRole("button", { name: "Full screen" })).toHaveCSS("border-color", "rgb(4, 5, 6)")

    // The exported SVG is the chart the page shows: its theme, in the scheme it was read in.
    const svg = await chart.evaluate((element: Exporting) => element.toAnimatedSvg({ title: "Toggle" }))
    expect(svg).toContain("color-scheme:dark;")
    expect(svg).toContain("--sc-active:light-dark(rgb(0, 100, 0), rgb(0, 255, 0))")
    expect(svg).toContain("--sc-node-border:rgb(1, 2, 3)")
    expect(svg).toContain("font-family:Georgia, serif")
    expect(svg).not.toContain("prefers-color-scheme")
  })

  test("a shadcn chart keeps its final-state colour override in an SVG export", async ({ page, baseURL }) => {
    await docsPage(
      page,
      baseURL,
      `<auto-visualizer id="themed" theme="light" preset="shadcn" style="--autoviz-final-fill: rgb(11, 22, 33)">
         <script type="application/json">
           {"id":"checkout","initial":"paying","states":{"paying":{"on":{"PAY":{"target":"paid"}}},"paid":{"type":"final"}}}
         </script>
       </auto-visualizer>`
    )
    const chart = page.locator("#themed")
    await expect(chart.getByRole("group", { name: "paid", exact: true })).toHaveCSS(
      "background-color",
      "rgb(11, 22, 33)"
    )
    const svg = await chart.evaluate((element: Exporting) => element.toAnimatedSvg({ title: "Checkout" }))
    expect(svg).toContain("--sc-final-fill:rgb(11, 22, 33)")
  })

  test("a shadcn chart follows a theme toggle on its containing section", async ({ page, baseURL }) => {
    await docsPage(
      page,
      baseURL,
      `<section id="docs">
         <auto-visualizer id="themed" preset="shadcn" src="/toggle.machine.json"></auto-visualizer>
       </section>`
    )
    const figure = page.locator("#themed").getByRole("figure")
    await expect(figure).toHaveCSS("color-scheme", "light")
    await page.locator("#docs").evaluate((section) => section.classList.add("dark"))
    await expect(figure).toHaveCSS("color-scheme", "dark")
  })

  test("a page sets line weight, corners, dimming and shadow, as it does colours", async ({ page, baseURL }) => {
    await docsPage(
      page,
      baseURL,
      `<auto-visualizer id="heavy" style="height: 300px" src="/toggle.machine.json"></auto-visualizer>`,
      `<style>#heavy { --autoviz-line-width: 3px; --autoviz-chrome-radius: 0px; --autoviz-shadow: none; --autoviz-dim-opacity: 0.5; }</style>`
    )
    const chart = page.locator("#heavy")
    await expect(chart.getByRole("group", { name: "on", exact: true })).toHaveCSS("border-top-width", "3px")
    await expect(chart.getByRole("group", { name: "on", exact: true })).toHaveCSS("opacity", "0.5")
    const zoom = chart
      .getByRole("button", { name: /zoom/i })
      .first()
      .locator("xpath=ancestor::*[contains(@class,'backdrop-blur')][1]")
    await expect(zoom).toHaveCSS("border-top-left-radius", "0px")
    await expect(zoom).toHaveCSS("box-shadow", "none")
  })

  test("a preset is a whole look by name, and the page's own properties still win", async ({ page, baseURL }) => {
    await docsPage(
      page,
      baseURL,
      `<auto-visualizer id="paper" preset="paper" theme="light" style="height: 300px" src="/toggle.machine.json"></auto-visualizer>
       <auto-visualizer id="night" preset="paper" theme="dark" style="height: 300px" src="/toggle.machine.json"></auto-visualizer>
       <auto-visualizer id="mine" preset="paper" theme="light" style="height: 300px" src="/toggle.machine.json"></auto-visualizer>
       <auto-visualizer id="plain" theme="light" style="height: 300px" src="/toggle.machine.json"></auto-visualizer>`,
      `<style>#mine { --autoviz-node-border: rgb(200, 0, 0); }</style>`
    )
    const on = (id: string) => page.locator(id).getByRole("group", { name: "on", exact: true })
    // Both schemes of the preset, and its corners.
    await expect(on("#paper")).toHaveCSS("border-top-color", "rgb(107, 86, 64)")
    await expect(on("#paper")).toHaveCSS("border-top-left-radius", "6px")
    await expect(on("#night")).toHaveCSS("border-top-color", "rgb(181, 159, 130)")
    // One property over a preset changes that one thing.
    await expect(on("#mine")).toHaveCSS("border-top-color", "rgb(200, 0, 0)")
    await expect(on("#mine")).toHaveCSS("border-top-left-radius", "6px")
    // No preset is the default look.
    await expect(on("#plain")).toHaveCSS("border-top-color", "rgb(47, 93, 84)")
    await expect(on("#plain")).toHaveCSS("border-top-left-radius", "10px")
    // An export takes the preset too.
    const svg = await page.locator("#paper").evaluate((element: Exporting) => element.toAnimatedSvg({ title: "paper" }))
    expect(svg).toContain("#faf6ee")
  })

  test("a theme that sets only a background keeps its text readable", async ({ page, baseURL }) => {
    await docsPage(
      page,
      baseURL,
      `<auto-visualizer id="pale" theme="dark" style="height: 300px" src="/toggle.machine.json"></auto-visualizer>
       <auto-visualizer id="plain" theme="dark" style="height: 300px" src="/toggle.machine.json"></auto-visualizer>`,
      `<style>#pale { --autoviz-canvas: rgb(255, 250, 240); --autoviz-active: rgb(253, 224, 71); }</style>`
    )
    const sendable = (id: string) =>
      page.locator(id).getByRole("button", { name: "TOGGLE", exact: true, disabled: false })
    const waiting = (id: string) =>
      page.locator(id).getByRole("button", { name: "TOGGLE", exact: true, disabled: true })
    // Dark text on the pale accent and on the pale canvas, though the chart's scheme is dark.
    await expect(sendable("#pale")).toHaveCSS("color", /^oklch\(0\.24 /)
    // A label the machine isn't waiting for is drawn fainter.
    await expect(waiting("#pale")).toHaveCSS("color", /^okl(ch|ab)\(0\.24 .* \/ 0\.75\)$/)
    // Untouched, the chart keeps the text colours it was designed with.
    await expect(sendable("#plain")).toHaveCSS("color", "rgb(58, 6, 40)")
    await expect(waiting("#plain")).toHaveCSS("color", /^oklab\(0\.95.* \/ 0\.75\)$/)
  })

  test("a key explains the marks on the chart, and a sent event travels its transition", async ({ page, baseURL }) => {
    await docsPage(
      page,
      baseURL,
      `<auto-visualizer id="keyed" style="height: 400px; width: 900px" src="/toggle.machine.json"
         walkthrough='[{"event":"TOGGLE"},{"event":"TOGGLE"}]'></auto-visualizer>`
    )
    const chart = page.locator("#keyed")
    await expect(chart.getByRole("group", { name: "off", exact: true })).toHaveAttribute("aria-current", "true")
    // Nothing has been sent yet: nothing travels.
    await expect(chart.locator(".sc-travel")).toHaveCount(0)

    await chart.getByRole("button", { name: /^Key/ }).click()
    await expect(chart.getByText("Where the machine is now")).toBeVisible()
    await expect(chart.getByText("An event you can send: click it")).toBeVisible()
    // The toggle has no final state, so the key doesn't explain one.
    await expect(chart.getByText(/final state/)).toHaveCount(0)
    await page.keyboard.press("Escape")

    const progress = chart.getByRole("group", { name: "Walkthrough" }).locator("span[aria-hidden]").first()
    await chart.getByRole("button", { name: "Next step" }).click()
    await expect(chart.locator(".sc-travel")).toHaveCount(1)
    await expect(progress).toHaveCSS("transform", "matrix(0.5, 0, 0, 1, 0, 0)")
    // Stepping back replays to an earlier state: no event was just sent.
    await chart.getByRole("button", { name: "Previous step" }).click()
    await expect(chart.locator(".sc-travel")).toHaveCount(0)
  })
})
