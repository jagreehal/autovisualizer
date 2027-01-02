import LZString from "lz-string"

import { expect, test } from "./fixtures"

type Checking = HTMLElement & { checkContrast(): Array<{ label: string }> }

test.describe("Landing page", () => {
  test("says what it is and whose it is not, and leads to the playground", async ({ page }) => {
    await page.goto("/")

    await expect(page.getByRole("heading", { level: 1 })).toContainText("Your state machine is already a diagram")
    await expect(page.getByRole("contentinfo")).toContainText("not affiliated with or endorsed by Stately")

    // Firefox and WebKit log an error for a script still loading when its page is left.
    await expect(page.locator("auto-visualizer").first()).toHaveAttribute("data-chart", "ready")
    await page.getByRole("link", { name: "Paste a machine" }).click()
    await expect(page).toHaveURL(/\/play$/)
    await expect(page.getByRole("status", { name: "Graph summary" })).toContainText("machine: checkout")
  })

  test("its charts are the embed: they step, show a change, and take a preset", async ({ page }) => {
    await page.goto("/")
    const chart = (id: string) => page.locator(`auto-visualizer#${id}`)

    const story = chart("signup")
    await expect(story.getByRole("group", { name: "form", exact: true })).toHaveAttribute("aria-current", "true")
    await story.getByRole("button", { name: "Next step" }).click()
    await expect(story.getByRole("group", { name: "creating", exact: true })).toHaveAttribute("aria-current", "true")

    await chart("review").scrollIntoViewIfNeeded()
    await expect(chart("review").getByRole("button", { name: "EXPIRE, added in this change" })).toBeVisible()
    await expect(chart("review").getByRole("button", { name: "TOO_MANY, removed in this change" })).toBeDisabled()

    await chart("themed").scrollIntoViewIfNeeded()
    const form = chart("themed").getByRole("group", { name: "form", exact: true })
    await expect(form).toHaveCSS("border-top-left-radius", "10px")
    await page.getByRole("group", { name: "Preset" }).getByRole("button", { name: "blueprint" }).click()
    await expect(chart("themed")).toHaveAttribute("preset", "blueprint")
    await expect(form).toHaveCSS("border-top-left-radius", "2px")

    for (const id of ["signup", "review", "themed"])
      expect(await chart(id).evaluate((element: Checking) => element.checkContrast()), id).toEqual([])
  })

  test("a link that carried code here, before the editor moved, still opens it", async ({ page }) => {
    const code = `import { createMachine } from "xstate"
export const linked = createMachine({ id: "linked", initial: "a", states: { a: {} } })`
    await page.goto(`/#code=${LZString.compressToEncodedURIComponent(code)}`)

    await expect(page).toHaveURL(/\/play#code=/)
    await page.getByRole("button", { name: "Run this code" }).click()
    await expect(page.getByRole("status", { name: "Graph summary" })).toContainText("machine: linked")
  })
})
