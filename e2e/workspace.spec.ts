import LZString from "lz-string"

import { expect, test } from "./fixtures"

test.describe("Workspace", () => {
  test.use({ permissions: ["clipboard-read", "clipboard-write"] })

  test("a share link reopens the same machine in another browser, where the reader is asked first", async ({
    visualizer,
    browser
  }) => {
    await visualizer.goto()
    await visualizer.loadExample("upload")
    const link = await visualizer.copyShareLink()

    const other = await browser.newContext()
    const fresh = await other.newPage()
    await fresh.goto(link)
    await fresh.getByRole("button", { name: "Run this code" }).click()
    await expect(fresh.getByRole("status", { name: "Graph summary" })).toContainText("machine: uploadMachine")
    await other.close()
  })

  test("a share link carries the session: the events sent, and so where the machine is", async ({
    visualizer,
    page,
    context
  }) => {
    await visualizer.goto()
    for (const event of ["ADD_ITEM", "CHECKOUT"]) await visualizer.canvas.send(event)
    const link = await visualizer.copyShareLink()
    expect(link).toContain("/play#s1=")
    // Sharing leaves the address alone, so a reload still opens what this browser has.
    expect(page.url()).not.toContain("#")

    // The reader's own link, in their own browser: nothing to ask, it opens where they were.
    const tab = await context.newPage()
    await tab.goto(link)
    await expect(tab.getByRole("group", { name: "address", exact: true })).toHaveAttribute("aria-current", "true")
    // The events were sent as the reader's own, so they can go back to the start.
    await tab.getByRole("button", { name: "Reset simulation" }).click()
    await expect(tab.getByRole("group", { name: "idle", exact: true })).toHaveAttribute("aria-current", "true")
    await expect(tab.getByRole("button", { name: "Run this code" })).toBeHidden()
    // Run, so theirs: the link is gone from the address and a reload doesn't go back to it.
    await expect.poll(() => tab.url()).not.toContain("#")
  })

  test("a review's link opens the change: what was added and removed, and only the condition that differs", async ({
    visualizer,
    page
  }) => {
    const door = (on: Record<string, { target: string } | { "@code": string }>) => ({
      id: "door",
      initial: "shut",
      states: { shut: { on }, open: {}, locked: {} }
    })
    const fn = (tries: number) => ({
      "@code": `({ context }) => { if (context.tries >= ${tries}) return { target: "locked" }; return { target: "open" } }`,
      "@lang": "ts"
    })
    const session = {
      code: JSON.stringify(door({ OPEN: fn(5), LOCK: { target: "locked" } })),
      base: door({ OPEN: fn(2), KICK: { target: "open" } })
    }
    await page.goto(`/play#s1=${LZString.compressToEncodedURIComponent(JSON.stringify(session))}`)
    await visualizer.runSharedCode()
    await expect(page.getByRole("button", { name: "KICK, removed in this change" })).toBeVisible()
    await expect(page.getByRole("button", { name: /^LOCK/ })).toBeEnabled()
    await expect(page.locator('[aria-description="when context.tries >= 2"]')).toBeVisible()
    await expect(page.locator('[aria-description="when context.tries >= 5"]')).toBeVisible()
    // Accepted once, so a reload opens the change again without asking.
    await page.reload()
    await expect(page.getByRole("button", { name: "KICK, removed in this change" })).toBeVisible()
  })

  test("sharing the chart keeps its code and event history together after an unsuccessful draw", async ({
    visualizer,
    browser
  }) => {
    await visualizer.goto()
    for (const event of ["ADD_ITEM", "CHECKOUT"]) await visualizer.canvas.send(event)
    await visualizer.paste("const = ;")
    await expect(visualizer.notifications.getByText("That code has a syntax error")).toBeVisible()
    await expect(visualizer.canvas.state("address")).toHaveAttribute("aria-current", "true")

    const link = await visualizer.copyShareLink()
    const other = await browser.newContext()
    try {
      const fresh = await other.newPage()
      await fresh.goto(link)
      await fresh.getByRole("button", { name: "Run this code" }).click()
      await expect(fresh.getByRole("group", { name: "address", exact: true })).toHaveAttribute("aria-current", "true")
    } finally {
      await other.close()
    }
  })

  test("a share link starts the machine with the object in its input", async ({ visualizer, page }) => {
    const code = `import { createMachine } from "xstate"
export const door = createMachine({
  id: "door",
  initial: "closed",
  context: ({ input }) => ({ hasKey: input.hasKey }),
  states: {
    closed: {
      on: { OPEN: ({ context }) => context.hasKey ? { target: "open" } : { target: "locked" } }
    },
    open: {},
    locked: {}
  }
})`
    const session = { code, input: { hasKey: true } }
    await page.goto(`/play#s1=${LZString.compressToEncodedURIComponent(JSON.stringify(session))}`)
    await visualizer.runSharedCode()
    await visualizer.canvas.send("OPEN", 1)
    await expect(page.getByRole("group", { name: "open", exact: true })).toHaveAttribute("aria-current", "true")
  })

  test("saving the SVG of a review comparison includes the removed transition", async ({ visualizer, page }) => {
    const after = { id: "door", initial: "closed", states: { closed: {}, open: {} } }
    const base = { ...after, states: { ...after.states, closed: { on: { OPEN: { target: "open" } } } } }
    const session = { code: JSON.stringify(after), base }
    await page.goto(`/play#s1=${LZString.compressToEncodedURIComponent(JSON.stringify(session))}`)
    await visualizer.runSharedCode()
    await expect(page.getByRole("button", { name: "OPEN, removed in this change" })).toBeVisible()
    const svg = await visualizer.saveAs("Export", "SVG image")
    expect(svg.text).toContain(">OPEN</text>")
  })

  test("pasting over what is there, then copying the embed, needs nothing else", async ({ visualizer, page }) => {
    await visualizer.goto()
    await visualizer.openCode()
    // As the keyboard leaves it: the old code is selected, so a paste replaces it.
    await page.keyboard.insertText('{ "id": "lamp", "initial": "off", "states": { "off": {} } }')
    await page.keyboard.press("ControlOrMeta+Enter")
    await expect(visualizer.summary).toContainText("machine: lamp")
    await visualizer.pick("Export", "Copy embed")
    await expect(visualizer.notifications.getByText("Embed copied")).toBeVisible()
    const copied = await page.evaluate(() => navigator.clipboard.readText())
    expect(copied).toMatch(/<auto-visualizer style="display: flow-root; height: 240px">/)
    expect(copied).toContain("lamp")
  })

  test("a chosen look goes with the embed, the export and the share link, and is remembered", async ({
    visualizer,
    page,
    browser
  }) => {
    await visualizer.goto()
    await visualizer.canvas.send("ADD_ITEM")
    await page.getByRole("button", { name: "Look", exact: true }).click()
    await page.getByRole("menuitemradio", { name: "ink" }).click()
    await expect(page.getByRole("menuitemradio", { name: "ink" })).toBeChecked()
    await page.keyboard.press("Escape")
    const chart = page.locator("auto-visualizer")
    await expect(chart).toHaveJSProperty("preset", "ink")
    // The machine stays where it was.
    await expect(page.getByRole("group", { name: "cart", exact: true })).toHaveAttribute("aria-current", "true")

    await visualizer.pick("Export", "Copy embed")
    await expect(visualizer.notifications.getByText("Embed copied")).toBeVisible()
    expect(await page.evaluate(() => navigator.clipboard.readText())).toContain(' preset="ink"')
    for (const kind of ["SVG image", "Animated SVG"])
      expect((await visualizer.saveAs("Export", kind)).text).toMatch(/--sc-active:#(c2410c|fb923c)/)
    const link = await visualizer.copyShareLink()

    await page.reload()
    await expect(chart).toHaveJSProperty("preset", "ink")

    const other = await browser.newContext()
    const fresh = await other.newPage()
    await fresh.goto(link)
    await fresh.getByRole("button", { name: "Run this code" }).click()
    await expect(fresh.locator("auto-visualizer")).toHaveJSProperty("preset", "ink")
    await other.close()
  })

  test("a Pine share link overrides the reader's saved look for that visit", async ({ visualizer, page, context }) => {
    await visualizer.goto()
    const chooseLook = async (name: string) => {
      await page.getByRole("button", { name: "Look", exact: true }).click()
      await page.getByRole("menuitemradio", { name, exact: true }).click()
      await page.keyboard.press("Escape")
    }
    await chooseLook("pine")
    const link = await visualizer.copyShareLink()
    await chooseLook("ink")

    const reader = await context.newPage()
    await reader.goto(link)
    await reader.getByRole("button", { name: "Look", exact: true }).click()
    await expect(reader.getByRole("menuitemradio", { name: "pine", exact: true })).toBeChecked()
    await reader.goto(new URL("/play", link).href)
    await reader.getByRole("button", { name: "Look", exact: true }).click()
    await expect(reader.getByRole("menuitemradio", { name: "ink", exact: true })).toBeChecked()
  })

  test("the start arrow stops outside the dashes around a selected state", async ({ visualizer, page }) => {
    await visualizer.goto()
    await page.getByRole("group", { name: "idle", exact: true }).click()
    const gap = () =>
      page.getByLabel("initial state").evaluate((arrow) => {
        const state = arrow.closest(".react-flow__node")
        const tip = arrow.querySelector("path:last-child")
        if (!(state instanceof HTMLElement) || tip === null) return undefined
        const box = state.getBoundingClientRect()
        return ((box.left - tip.getBoundingClientRect().right) * state.offsetWidth) / box.width
      })
    await expect.poll(gap).toBeGreaterThanOrEqual(7.9)
  })

  test("the copied walkthrough replays with the input from the shared session", async ({ visualizer, page }) => {
    const session = {
      code: `import { createMachine } from "xstate"
export const door = createMachine({
  id: "door",
  initial: "closed",
  context: ({ input }) => ({ hasKey: input?.hasKey }),
  states: {
    closed: {
      on: { OPEN: ({ context }) => context.hasKey ? { target: "open" } : { target: "locked" } }
    },
    open: {},
    locked: {}
  }
})`,
      input: { hasKey: true }
    }
    await page.goto(`/play#s1=${LZString.compressToEncodedURIComponent(JSON.stringify(session))}`)
    await visualizer.runSharedCode()
    await visualizer.canvas.send("OPEN", 1)
    await visualizer.pick("Export", "Copy embed")
    await expect(visualizer.notifications.getByText("Embed copied")).toBeVisible()
    const input = await page.evaluate(async () => {
      const template = document.createElement("template")
      template.innerHTML = await navigator.clipboard.readText()
      return template.content.querySelector("auto-visualizer")?.getAttribute("input")
    })
    expect(JSON.parse(input ?? "null")).toEqual(session.input)
  })

  test("a link that was cut short says so, and opens what the browser last had", async ({ visualizer, page }) => {
    await page.goto("/play#s1=not-a-link")
    await expect(visualizer.notifications.getByText("That link couldn't be read")).toBeVisible()
    await visualizer.assertLoaded()
  })

  test("code from a share link waits for the user and is not autosaved", async ({ visualizer, page }) => {
    await visualizer.gotoSharedLink(`import { createMachine } from "xstate"
export const linked = createMachine({ id: "linked", initial: "a", states: { a: {} } })`)

    await expect(page.getByRole("alert").filter({ hasText: "This link contains code" })).toBeVisible()
    await expect(visualizer.summary).toBeHidden()
    expect(await page.evaluate(() => localStorage.getItem("autovisualizer:code"))).toBeNull()

    await visualizer.runSharedCode()
    await expect(visualizer.summary).toContainText("machine: linked")
  })

  test("code survives a reload through autosave", async ({ visualizer, page }) => {
    await visualizer.goto()
    await visualizer.loadExample("player")
    await expect(visualizer.summary).toContainText("machine: player")

    await page.reload()

    await expect(visualizer.summary).toContainText("machine: player")
  })

  test("loading an example can be undone", async ({ visualizer }) => {
    await visualizer.goto()
    await visualizer.loadExample("player")

    await visualizer.notifications.getByRole("button", { name: "Undo" }).click()

    await expect(visualizer.summary).toContainText("machine: checkout")
  })

  test("what is typed while a chart loads stays, drawn or not, and survives a reload", async ({ visualizer, page }) => {
    let load = () => {}
    const held = new Promise<void>((resolve) => (load = resolve))
    await page.route(/\/assets\/worker-.*\.js/, async (route) => {
      await held
      await route.continue()
    })
    await page.goto("/play")
    const unfinished = "createMachine({ id: "
    await visualizer.paste(unfinished)
    load()
    await visualizer.assertLoaded()
    const box = visualizer.code.getByRole("textbox")
    await expect(box).toHaveValue(unfinished)
    // One that can't be drawn opens the box again, to finish it.
    await page.reload()
    await expect(box).toHaveValue(unfinished)
  })

  test("the theme choice persists across reloads", async ({ visualizer, page }) => {
    await page.emulateMedia({ colorScheme: "dark" })
    await visualizer.goto()
    await expect(page.locator("html")).toHaveClass(/dark/)

    await visualizer.toggleTheme()
    await page.reload()

    await expect(page.locator("html")).not.toHaveClass(/dark/)
  })

  test("a pasted definition, diagram or module is drawn, and one that can't be leaves the chart alone", async ({
    visualizer
  }) => {
    await visualizer.goto()

    await visualizer.paste('{ "id": "door", "initial": "open", "states": { "open": {} } }')
    await expect(visualizer.summary).toContainText("machine: door")

    await visualizer.paste("stateDiagram-v2\n  [*] --> Idle\n  Idle --> Busy : GO")
    await expect(visualizer.canvas.state("Busy")).toBeVisible()

    await visualizer.paste("const = ;")
    await expect(visualizer.notifications.getByText("That code has a syntax error")).toBeVisible()
    await expect(visualizer.canvas.state("Busy")).toBeVisible()
    await expect(visualizer.code.getByRole("textbox")).toHaveValue("const = ;")
  })

  test("code that creates several machines lets the reader pick one", async ({ visualizer, page }) => {
    await visualizer.goto()
    await visualizer.paste(`import { createMachine } from "xstate"
export const first = createMachine({ id: "first", initial: "a", states: { a: {} } })
export const second = createMachine({ id: "second", initial: "b", states: { b: {} } })`)

    await page.getByRole("button", { name: "Machine: first" }).click()
    await page.getByRole("menuitem", { name: "second" }).click()

    await expect(visualizer.canvas.state("b")).toHaveAttribute("aria-current", "true")
  })

  test("the playground can select the second unexported machine without an explicit ID", async ({
    visualizer,
    page
  }) => {
    await visualizer.goto()
    await visualizer.paste(`import { createMachine } from "xstate"
const checkout = createMachine({ initial: "cart", states: { cart: {} } })
const payment = createMachine({ initial: "pending", states: { pending: {} } })`)

    await expect(visualizer.canvas.state("cart")).toHaveAttribute("aria-current", "true")
    await page.getByRole("button", { name: /^Machine:/ }).click()
    await page.getByRole("menuitem").nth(1).click()

    await expect(visualizer.canvas.state("pending")).toHaveAttribute("aria-current", "true")
  })

  test("a share link reopens the selected version when both machines have the same ID", async ({
    visualizer,
    page
  }) => {
    await visualizer.goto()
    await visualizer.paste(`import { createMachine } from "xstate"
export const before = createMachine({ id: "checkout", initial: "cart", states: { cart: {} } })
export const after = createMachine({ id: "checkout", initial: "review", states: { review: {} } })`)

    await expect(visualizer.canvas.state("cart")).toHaveAttribute("aria-current", "true")
    await page.getByRole("button", { name: "Machine: checkout" }).click()
    await page.getByRole("menuitem", { name: "checkout (2)" }).click()
    await expect(visualizer.canvas.state("review")).toHaveAttribute("aria-current", "true")

    await page.goto(await visualizer.copyShareLink())
    await expect(visualizer.canvas.state("review")).toHaveAttribute("aria-current", "true")
  })

  test("pastes a Mermaid state diagram with title front matter", async ({ visualizer }) => {
    await visualizer.goto()
    await visualizer.paste(`---
title: Door
---
stateDiagram-v2
  [*] --> Closed
  Closed --> Open : OPEN`)
    await expect(visualizer.canvas.state("Closed")).toHaveAttribute("aria-current", "true")
    await visualizer.canvas.send("OPEN")
    await expect(visualizer.canvas.state("Open")).toHaveAttribute("aria-current", "true")
  })
})
