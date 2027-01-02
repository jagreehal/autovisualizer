import AxeBuilder from "@axe-core/playwright"

import { expect, test } from "./fixtures"

const PAGES = ["", "quick-start/", "playground/", "embed/", "docs-sites/", "readme-and-prs/", "theming/", "action/"]
const LOOKUPS = ["agents/", "reference/", "accessibility/", "security/"]

test.describe("Docs site", () => {
  test("its map leads to the page for what a reader wants", async ({ page }) => {
    await page.goto("/docs")
    await expect(page).toHaveURL(/\/docs\/$/)
    await page.locator("#map").getByRole("button", { name: "put it on a page" }).click()
    await page.getByRole("link", { name: "Read: On a web page" }).click()
    await expect(page).toHaveURL(/\/docs\/embed\/$/)
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Embed a statechart")
  })

  test("an example runs under its code, in the look and theme chosen", async ({ page }) => {
    await page.goto("/docs/quick-start/")
    const chart = page.locator(".live-example auto-visualizer").first()
    await chart.scrollIntoViewIfNeeded()
    await chart.getByRole("button", { name: "TOGGLE" }).first().click()
    await expect(chart.getByRole("group", { name: "on", exact: true })).toHaveAttribute("aria-current", "true")

    await page.getByLabel("Look of the charts").first().selectOption("blueprint")
    await page.getByLabel("Select theme").first().selectOption("dark")
    await expect(chart).toHaveAttribute("preset", "blueprint")
    await expect(chart).toHaveAttribute("theme", "dark")
    await page.goto("/play")
    await expect(page.locator("html")).toHaveClass(/dark/)
    await expect.poll(() => page.evaluate(() => localStorage.getItem("autovisualizer:look"))).toBe("blueprint")
  })

  test("Auto goes on following the system from page to page", async ({ page }) => {
    await page.emulateMedia({ colorScheme: "light" })
    await page.goto("/docs/")
    const theme = page.getByLabel("Select theme").first()
    await theme.selectOption("dark")
    await theme.selectOption("auto")
    await page.goto("/play")
    await expect(page.getByRole("status", { name: "Graph summary" })).toContainText("machine: checkout")
    await page.goto("/docs/quick-start/")
    await expect(theme).toHaveValue("auto")
    await page.emulateMedia({ colorScheme: "dark" })
    await expect(page.locator("auto-visualizer").first()).toHaveAttribute("theme", "dark")
  })

  test("the narrated walkthrough moves", async ({ page }) => {
    await page.goto("/docs/embed/")
    const chart = page.locator(".live-example auto-visualizer[speak]")
    await chart.scrollIntoViewIfNeeded()
    await chart.getByRole("button", { name: "Next step" }).click()
    await expect(chart.getByRole("group", { name: "address", exact: true })).toHaveAttribute("aria-current", "true")
  })

  test("every link between its pages lands", async ({ page }) => {
    await page.goto("/docs/")
    const broken = await page.evaluate(
      async (paths) => {
        const read = async (path: string) =>
          [path, new DOMParser().parseFromString(await (await fetch(path)).text(), "text/html")] as const
        const pages = new Map(await Promise.all(paths.map(read)))
        return [...pages].flatMap(([at, page]) =>
          [...page.querySelectorAll("a[href]")]
            .map((link) => new URL(link.getAttribute("href") ?? "", new URL(at, location.href)))
            .filter((to) => to.origin === location.origin && to.pathname.startsWith("/docs"))
            .filter((to) => !pages.get(to.pathname)?.getElementById(decodeURIComponent(to.hash.slice(1)) || "_top"))
            .map((to) => `${at} -> ${to.pathname}${to.hash}`)
        )
      },
      [...PAGES, ...LOOKUPS].map((path) => `/docs/${path}`)
    )
    expect(broken).toEqual([])
  })

  for (const colorScheme of ["light", "dark"] as const)
    test(`reads well in ${colorScheme}`, async ({ page }) => {
      await page.emulateMedia({ colorScheme })
      for (const path of ["/docs/", "/docs/embed/", "/docs/reference/"]) {
        await page.goto(path)
        for (const chart of await page.locator("auto-visualizer").all()) {
          await chart.scrollIntoViewIfNeeded()
          await expect(chart).toHaveAttribute("data-chart", "ready")
        }
        // Starlight names its search button "Search" and shows the shortcut beside it.
        const axe = new AxeBuilder({ page })
          .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
          .exclude("button[data-open-modal]")
        expect((await axe.analyze()).violations).toEqual([])
      }
    })
})
