import { expect, test } from "./fixtures"
import { docsPage, TOGGLE_JSON } from "./docs-page"

test.describe("<auto-visualizer> showing a change", () => {
  test("shows a change against a base version, the page's colours and a caption", async ({ page, baseURL }) => {
    const before = {
      id: "checkout",
      initial: "payment",
      states: {
        payment: { on: { FAIL: { target: "declined" } } },
        declined: { on: { REFUND: { target: "refund" } } },
        refund: {}
      }
    }
    const after = {
      ...before,
      states: {
        payment: { description: "Waits for the bank", on: { FAIL: { target: "declined" } } },
        declined: { on: { RETRY: { target: "payment" } } },
        refund: {}
      }
    }
    await docsPage(
      page,
      baseURL,
      `<script type="application/json" id="before">${JSON.stringify(before)}</script>
       <auto-visualizer id="diff" style="height: 400px" theme="light" base="#before" definition='${JSON.stringify(after)}'
         colors='{"payment":"rgb(139, 92, 246)"}' caption="refund can no longer be reached"></auto-visualizer>`
    )
    const chart = page.locator("#diff")
    await expect(chart.getByRole("figure", { name: "refund can no longer be reached" })).toBeVisible()
    await expect(chart.getByRole("button", { name: "RETRY, added in this change" })).toBeVisible()
    // Still drawn, so the reader sees what went, but nothing to send.
    await expect(chart.getByRole("button", { name: "REFUND, removed in this change" })).toBeDisabled()
    await expect(chart.getByRole("img", { name: /Unreachable/ })).toHaveCount(1)
    const payment = chart.getByRole("group", { name: "payment", exact: true })
    await expect(payment).toContainText("Waits for the bank")
    // The page's colour, a shade darker where that takes its outline to 3:1: the same hue.
    await expect(payment).toHaveCSS("border-color", /^oklch\(0\.55 0\.\d+ 29[23]/)
  })

  test("marks a state nothing leads to, and undoes the last event", async ({ page, baseURL }) => {
    const machine = {
      id: "job",
      initial: "queued",
      states: {
        queued: { on: { START: { target: "running" } } },
        running: { on: { FINISH: { target: "done" } } },
        paused: { on: { RESUME: { target: "running" } } },
        done: { type: "final" }
      }
    }
    await docsPage(
      page,
      baseURL,
      `<auto-visualizer id="job" style="height: 400px" definition='${JSON.stringify(machine)}'></auto-visualizer>`
    )
    const chart = page.locator("#job")
    const at = (name: string) => chart.getByRole("group", { name, exact: true })
    await expect(at("paused").getByRole("img", { name: /Unreachable/ })).toBeVisible()
    await expect(chart.getByRole("img", { name: /Unreachable/ })).toHaveCount(1)

    const undo = chart.getByRole("button", { name: "Undo the last event" })
    await expect(undo).toBeDisabled()
    await chart.getByRole("button", { name: "START" }).click()
    await chart.getByRole("button", { name: "FINISH" }).click()
    await expect(at("done")).toHaveAttribute("aria-current", "true")
    await undo.click()
    await expect(at("running")).toHaveAttribute("aria-current", "true")
    await undo.click()
    await expect(at("queued")).toHaveAttribute("aria-current", "true")
    await expect(undo).toBeDisabled()
  })

  test("links a state to its source, and lists the paths a change left", async ({ page, baseURL }) => {
    const at = (filePath: string, line: number) => ({ meta: { location: { filePath, line, column: 3 } } })
    const door = {
      id: "door",
      initial: "shut",
      states: {
        shut: { ...at("src/door.ts", 4), on: { OPEN: { target: "open" } } },
        open: at("src/door.ts", 9),
        local: at("/Users/someone/door.ts", 2)
      }
    }
    const before = {
      ...door,
      states: { ...door.states, shut: { on: { OPEN: { target: "open" }, KICK: { target: "local" } } } }
    }
    await docsPage(
      page,
      baseURL,
      `<auto-visualizer id="door" source="https://github.com/me/app/blob/main/{path}#L{line}" style="height: 420px"
         definition='${JSON.stringify(door)}' base='${JSON.stringify(before)}'></auto-visualizer>`
    )
    const chart = page.locator("#door")
    const link = chart.getByRole("link", { name: /^Open the source/ })
    await expect(chart.getByRole("button", { name: "KICK, removed in this change" })).toBeVisible()
    await expect(link).toBeHidden()

    // A removed transition is drawn, and is no way to get there.
    await chart.getByRole("button", { name: /^Paths/ }).click()
    const paths = chart.getByRole("dialog", { name: "Paths" })
    await expect(paths.getByRole("listitem").filter({ hasText: "local" })).toContainText("No way here")
    await page.keyboard.press("Escape")

    await chart.getByRole("group", { name: "open", exact: true }).click()
    await expect(chart.getByRole("group", { name: "open", exact: true })).toHaveAttribute("aria-current", "true")
    await expect(link).toHaveAttribute("href", "https://github.com/me/app/blob/main/src/door.ts#L9")
    await expect(link).toContainText("src/door.ts:9")

    // A path on somebody's disk is not put in a web link.
    await chart.getByRole("group", { name: "local", exact: true }).click()
    await expect(link).toBeHidden()
  })

  test("a base that can't load says why, and fixing it takes the alert away", async ({ page, baseURL }) => {
    const bad = { id: "toggle", states: { off: { entry: { "@code": "() => {}" } } } }
    await docsPage(
      page,
      baseURL,
      `<auto-visualizer id="fixed" style="height: 300px" base='${JSON.stringify(bad)}'
         definition='${TOGGLE_JSON}'></auto-visualizer>`
    )
    const chart = page.locator("#fixed")
    await expect(chart.getByRole("alert")).toContainText("The base attribute")
    await chart.evaluate((element, base) => element.setAttribute("base", base), TOGGLE_JSON)
    await expect(chart.getByRole("alert")).toHaveCount(0)
    await expect(chart.getByRole("group", { name: "off", exact: true })).toBeVisible()
  })
})
