import { expect, test } from "./fixtures"

test.describe("Bad code", () => {
  test("a syntax error is reported", async ({ visualizer, page }) => {
    await visualizer.gotoWithCode("const = ;")

    await expect(visualizer.notifications.getByText("That code has a syntax error")).toBeVisible()
    // What went wrong is readable in the page's own scheme.
    await expect(visualizer.notifications.locator("[data-sonner-toaster]")).toHaveAttribute(
      "data-sonner-theme",
      await page.evaluate(() => (document.documentElement.classList.contains("dark") ? "dark" : "light"))
    )
  })

  test("code without a machine says so", async ({ visualizer }) => {
    await visualizer.gotoWithCode("export const answer = 42")

    await expect(visualizer.notifications.getByText("No machine in that code")).toBeVisible()
  })

  test("an infinite loop is stopped and the app keeps working", async ({ visualizer }) => {
    await visualizer.gotoWithCode("while (true) {}")

    await expect(visualizer.notifications.getByText("That code took too long")).toBeVisible({ timeout: 10_000 })

    await visualizer.loadExample("checkout")
    await expect(visualizer.summary).toContainText("machine: checkout")
  })
})
