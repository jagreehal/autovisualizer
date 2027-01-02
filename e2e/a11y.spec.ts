import AxeBuilder from "@axe-core/playwright"

import { expect, test } from "./fixtures"

import type { Page } from "@playwright/test"

/** What axe finds, as lines a failure message can show: the rule, and the element it is about. */
async function violations(page: Page, options: { readonly include?: string } = {}) {
  const builder = new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
  const results = await (options.include === undefined ? builder : builder.include(options.include)).analyze()
  return results.violations.flatMap((violation) =>
    violation.nodes.map((node) => `${violation.id}: ${node.target.join(" ")} (${violation.help})`)
  )
}

test.describe("Accessibility, by axe", () => {
  for (const scheme of ["light", "dark"] as const) {
    test(`the landing page and its charts pass in ${scheme}`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme })
      await page.goto("/")
      const first = page.locator("auto-visualizer").first()
      await expect(first.getByRole("figure")).toBeVisible()
      expect(await violations(page)).toEqual([])
    })

    test(`the playground passes in ${scheme}, with its code and its Connect panel open and closed`, async ({
      visualizer,
      page
    }) => {
      await page.emulateMedia({ colorScheme: scheme })
      await visualizer.goto()
      await expect(visualizer.canvas.state("idle")).toBeVisible()
      expect(await violations(page)).toEqual([])
      await page.getByRole("button", { name: "Connect" }).click()
      await expect(page.getByRole("link", { name: "Add to Claude" })).toBeVisible()
      // Its colours are its own once it has faded in.
      await page.evaluate(() => Promise.all(document.getAnimations().map((animation) => animation.finished)))
      expect(await violations(page)).toEqual([])
      await page.keyboard.press("Escape")
      await expect(page.getByRole("dialog")).toHaveCount(0)
      await visualizer.openCode()
      expect(await violations(page)).toEqual([])
    })
  }
})
