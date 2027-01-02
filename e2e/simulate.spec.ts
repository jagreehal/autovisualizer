import { expect, test } from "./fixtures"

test.describe("Simulating a machine", () => {
  test.use({ permissions: ["clipboard-read", "clipboard-write"] })

  test("walks the shortest path to a state, steps back, and copies the run as a test", async ({ visualizer, page }) => {
    await visualizer.goto()

    await visualizer.canvas.root.getByRole("button", { name: /^Paths/ }).click()
    const paths = visualizer.canvas.root.getByRole("dialog", { name: "Paths" })
    await expect(paths.getByRole("listitem").filter({ hasText: "refund" })).toContainText("No way here")
    await expect(paths.getByRole("listitem").filter({ hasText: "idle" })).toContainText("Starts here")
    await paths.getByRole("button", { name: /^confirmed/ }).click()
    await expect(visualizer.canvas.state("confirmed")).toHaveAttribute("aria-current", "true")
    expect((await visualizer.canvas.run()).run).toHaveLength(5)

    // Undo takes back the last event alone.
    await visualizer.canvas.undo()
    await expect(visualizer.canvas.state("payment")).toHaveAttribute("aria-current", "true")
    expect((await visualizer.canvas.run()).run).toHaveLength(4)

    await visualizer.pick("More", "Copy as a test")
    await expect(visualizer.notifications.getByText("Test copied")).toBeVisible()
    const copied = await page.evaluate(() => navigator.clipboard.readText())
    expect(copied).toContain('test("checkout: ADD_ITEM, CHECKOUT, SUBMIT", () => {')
    expect(copied).toContain('actor.send({"type":"SUBMIT"})\n  expect(actor.getSnapshot().value).toEqual("payment")')
  })

  test("clicking events walks checkout to its final state", async ({ visualizer }) => {
    await visualizer.goto()

    for (const event of ["ADD_ITEM", "CHECKOUT", "SUBMIT", "PAID"]) await visualizer.canvas.send(event)

    await expect(visualizer.canvas.state("confirmed")).toHaveAttribute("aria-current", "true")
    expect(await visualizer.canvas.run()).toMatchObject({ done: true, context: { items: 1 } })
  })

  test("clicking a state walks the machine there, an event at a time", async ({ visualizer }) => {
    await visualizer.goto()

    // The way there shows before the click.
    await visualizer.canvas.state("confirmed").hover()
    await expect(visualizer.canvas.root.locator('path[style*="stroke-dasharray: 9"]')).toHaveCount(4)
    await visualizer.canvas.state("confirmed").click()

    await expect(visualizer.canvas.state("confirmed")).toHaveAttribute("aria-current", "true")
    expect((await visualizer.canvas.run()).run.map((step) => step.event?.type)).toEqual([
      undefined,
      "ADD_ITEM",
      "CHECKOUT",
      "SUBMIT",
      "PAID"
    ])
    // Nothing transitions to refund, so a click there only inspects it.
    await visualizer.canvas.reset()
    await visualizer.canvas.state("refund").click()
    await expect(visualizer.canvas.state("idle")).toHaveAttribute("aria-current", "true")
  })

  test("the keyboard explores the chart: arrows move between states, Enter goes there", async ({
    visualizer,
    page
  }) => {
    await visualizer.goto()

    const across = page.getByRole("button", { name: "Lay out left to right" })
    await expect(visualizer.canvas.state("idle")).toBeVisible()
    if (await across.isVisible()) await across.click()
    await expect(page.getByRole("button", { name: "Lay out top to bottom" })).toBeVisible()

    // Tab lands on the state the machine is in.
    await visualizer.canvas.state("idle").focus()
    await page.keyboard.press("ArrowRight")
    await expect(visualizer.canvas.state("cart")).toBeFocused()
    await page.keyboard.press("ArrowRight")
    await expect(visualizer.canvas.state("address")).toBeFocused()
    await page.keyboard.press("Enter")

    await expect(visualizer.canvas.state("address")).toHaveAttribute("aria-current", "true")
    expect((await visualizer.canvas.run()).run).toHaveLength(3)
    // One state takes Tab, so the chart is one stop on the page.
    await expect(visualizer.canvas.root.locator('[data-state-id][tabindex="0"]')).toHaveCount(1)
  })

  test("a guard's condition is written on the transition it chooses", async ({ visualizer }) => {
    await visualizer.goto()

    const fail = (branch: number) => visualizer.canvas.root.getByRole("button", { name: `FAIL (branch ${branch})` })
    await expect(fail(1)).toHaveAttribute("aria-description", "when context.attempts >= 2")
    // Drawn on the pill by CSS, from this attribute.
    await expect(fail(1).locator("[data-guard]")).toHaveAttribute("data-guard", "[attempts >= 2]")
    expect(
      await fail(1)
        .locator("[data-guard]")
        .evaluate((element) => getComputedStyle(element, "::before").content)
    ).toBe('"[attempts >= 2]"')
    await expect(fail(2)).toHaveAttribute("aria-description", "when else")
  })

  test("only events the active state accepts can be clicked", async ({ visualizer }) => {
    await visualizer.goto()

    await expect(visualizer.canvas.pills("CHECKOUT")).toBeDisabled()
    await visualizer.canvas.send("ADD_ITEM")
    await expect(visualizer.canvas.pills("CHECKOUT")).toBeEnabled()
  })

  test("a guard runs: the first failed payment retries, later ones decline", async ({ visualizer }) => {
    await visualizer.goto()
    for (const event of ["ADD_ITEM", "CHECKOUT", "SUBMIT"]) await visualizer.canvas.send(event)

    await visualizer.canvas.send("FAIL", 1)
    await expect.poll(() => visualizer.canvas.run()).toMatchObject({ context: { attempts: 1 } })
    await expect(visualizer.canvas.state("payment")).toHaveAttribute("aria-current", "true")

    await visualizer.canvas.send("FAIL", 1)
    await expect.poll(() => visualizer.canvas.run()).toMatchObject({ context: { attempts: 2 } })
    await visualizer.canvas.send("FAIL", 1)
    await expect(visualizer.canvas.state("declined")).toHaveAttribute("aria-current", "true")
  })

  test("reset returns to the initial state and forgets the events sent", async ({ visualizer }) => {
    await visualizer.goto()
    await visualizer.canvas.send("ADD_ITEM")
    await expect(visualizer.canvas.state("cart")).toHaveAttribute("aria-current", "true")

    await visualizer.canvas.reset()

    await expect(visualizer.canvas.state("idle")).toHaveAttribute("aria-current", "true")
    expect((await visualizer.canvas.run()).run).toHaveLength(1)
  })
})
