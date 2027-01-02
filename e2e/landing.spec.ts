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

  for (const path of ["/", "/play"])
    test(`${path} shows how to connect an assistant, on a phone too`, async ({ page, visualizer }) => {
      await page.setViewportSize({ width: 320, height: 700 })
      await page.goto(path)
      if (path === "/play") {
        // Several machines, the shown one with a long name: the picker gives way to the buttons.
        const machine = (id: string) => `createMachine({ id: "${id}", initial: "a", states: { a: {} } })`
        const code = `import { createMachine } from "xstate"\nexport const a = ${machine("aVeryLongMachineNameForSuchANarrowPhone")}\nexport const b = ${machine("b")}`
        await visualizer.paste(code)
        await expect(page.getByRole("button", { name: /^Machine: aVery/ })).toBeVisible()
        await expect(page.getByRole("button", { name: "Connect" })).toBeInViewport({ ratio: 1 })
        await expect(page.getByRole("button", { name: "Toggle theme" })).toBeInViewport({ ratio: 1 })
        await page.getByRole("button", { name: "Connect" }).click()
      }
      const place =
        path === "/play" ? page.getByRole("dialog", { name: "Connect an assistant" }) : page.getByRole("main")
      await expect(place.getByRole("link", { name: "Add to Claude" })).toHaveAttribute(
        "href",
        "https://claude.ai/customize/connectors?modal=add-custom-connector&connectorName=Autovisualizer&connectorUrl=https%3A%2F%2Fauto-visualizer.vercel.app%2Fmcp"
      )
      await expect(
        place.getByText(
          "claude mcp add --transport http --scope user autovisualizer https://auto-visualizer.vercel.app/mcp",
          { exact: true }
        )
      ).toBeVisible()
      const commands = place.getByText(/^(npx|claude|codex) /)
      await expect(commands).toHaveCount(3)
      for (const command of await commands.all()) {
        const box = await command.boundingBox()
        expect((box?.x ?? 0) + (box?.width ?? 999)).toBeLessThanOrEqual(320)
      }
      if (path === "/play") await expect(place).toBeInViewport({ ratio: 1 })
    })

  test("a command copies, or says to select it where the browser refuses", async ({ page }) => {
    // Each engine grants the clipboard its own way, so one of the test's own stands in: it takes one copy, then refuses.
    await page.addInitScript(() => {
      const { dataset } = document.createElement("i")
      const writeText = (text: string) => {
        if (dataset["copied"] !== undefined) return Promise.reject(new Error("refused"))
        dataset["copied"] = text
        document.documentElement.dataset["copied"] = text
        return Promise.resolve()
      }
      Object.defineProperty(navigator, "clipboard", { value: { writeText } })
    })
    await page.goto("/")
    const copy = page.getByRole("button", { name: "Copy the skills command" })
    await copy.click()
    await expect(page.getByRole("status").filter({ hasText: "Copied" })).toBeAttached()
    await expect(page.locator("html")).toHaveAttribute("data-copied", "npx skills add jagreehal/autovisualizer")
    await copy.click()
    await expect(page.getByText("Select the text instead.")).toBeVisible()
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
