import { readFile } from "node:fs/promises"

import { expect, test } from "./fixtures"

import type { Locator, Page } from "@playwright/test"

/**
 * A docs page on another origin: the same server under 127.0.0.1 instead of localhost. It must be
 * a real loopback page, or Chrome's local network checks block the embed. `body` is its HTML.
 */
async function docsPage(page: Page, baseURL: string | undefined, body: string, head = "") {
  const docs = new URL(baseURL ?? "")
  docs.hostname = "127.0.0.1"
  const toggle = await readFile("e2e/fixtures/toggle.machine.json", "utf8")
  await page.route(`${docs.origin}/toggle.machine.json`, (route) =>
    route.fulfill({ contentType: "application/json", body: toggle })
  )
  // Any page on that origin will do; build the docs page into it.
  await page.goto(`${docs.origin}/embed/custom-elements.json`)
  await page.evaluate(
    ([html, extraHead, embed]) => {
      document.head.insertAdjacentHTML("beforeend", extraHead)
      document.body.innerHTML = html
      const script = document.createElement("script")
      script.type = "module"
      script.src = embed
      document.head.append(script)
    },
    [body, head, `${baseURL}/embed/embed.js`] as const
  )
}

/** The zoom a chart is drawn at. */
const zoomOf = (chart: Locator) =>
  chart.locator(".react-flow__viewport").evaluate((element) => new DOMMatrix(getComputedStyle(element).transform).a)

/** Whether a state's box is within the sides of its chart. */
async function shows(chart: Locator, state: string) {
  const canvas = await chart.locator(".react-flow").boundingBox()
  const box = await chart.getByRole("group", { name: state, exact: true }).boundingBox()
  if (canvas === null || box === null) throw new Error(`${state} has no box`)
  return box.x >= canvas.x && box.x + box.width <= canvas.x + canvas.width
}

const TOGGLE = `import { createMachine } from "xstate"
export const toggle = createMachine({
  id: "toggle",
  initial: "off",
  states: { off: { on: { TOGGLE: { target: "on" } } }, on: { on: { TOGGLE: { target: "off" } } } }
})`

test.describe("The <auto-visualizer> embed", () => {
  test("renders and simulates on another origin's page", async ({ page, baseURL }) => {
    await docsPage(
      page,
      baseURL,
      `<style>button { background: hotpink !important }</style>
       <meta name="auto-visualizer-fences" content="on">
       <pre><code class="language-statechart">${TOGGLE}</code></pre>
       <auto-visualizer id="json" src="/toggle.machine.json" style="height: 500px"></auto-visualizer>`
    )

    const chart = page.locator("#json")
    const off = chart.getByRole("group", { name: "off", exact: true })
    const on = chart.getByRole("group", { name: "on", exact: true })
    await expect(off).toHaveAttribute("aria-current", "true")
    await expect(chart).toHaveCSS("height", "500px")
    // An opt-in in the body (where visitors' Markdown lands) is ignored: the fence stays code.
    await expect(page.locator("pre")).toHaveCount(1)
    await expect(page.locator("auto-visualizer")).toHaveCount(1)

    await chart.getByRole("button", { name: "TOGGLE" }).and(chart.locator(":enabled")).click()
    await expect(on).toHaveAttribute("aria-current", "true")
    await expect(off).not.toHaveAttribute("aria-current")

    // The page's CSS stays outside the shadow root.
    await expect(chart.getByRole("button", { name: "Reset simulation" })).not.toHaveCSS(
      "background-color",
      "rgb(255, 105, 180)"
    )
  })

  test("reads docs markup: a Markdown fence, source in the tag, a walkthrough, loud failures", async ({
    page,
    baseURL
  }) => {
    await docsPage(
      page,
      baseURL,
      `<pre><code class="language-statechart">${TOGGLE}</code></pre>
       <auto-visualizer id="walk" style="height: 300px"
         walkthrough='[{"event":"TOGGLE","note":"switch it on"}]'>
         <script type="text/typescript">${TOGGLE}</script>
       </auto-visualizer>
       <auto-visualizer id="wrong" events="NOPE" style="height: 120px">
         <script type="text/typescript">${TOGGLE}</script>
       </auto-visualizer>`,
      `<meta name="auto-visualizer-fences" content="on">`
    )

    // The fence became a chart.
    await expect(page.locator("pre")).toHaveCount(0)
    await expect(page.locator("auto-visualizer")).toHaveCount(3)

    const walk = page.locator("#walk")
    const bar = walk.getByRole("group", { name: "Walkthrough" })
    await expect(walk.getByRole("group", { name: "off", exact: true })).toHaveAttribute("aria-current", "true")
    await bar.getByRole("button", { name: "Next step" }).click()
    await expect(walk.getByRole("group", { name: "on", exact: true })).toHaveAttribute("aria-current", "true")
    await expect(bar).toContainText("switch it on")
    // The step is in the URL, so a link opens the walkthrough here.
    expect(new URL(page.url()).hash).toBe("#walk/1")

    // An event the machine doesn't accept shows an error.
    await expect(page.locator("#wrong").getByRole("alert")).toHaveText('"NOPE" isn\'t accepted in state "off"')
  })

  test("draws and steps a Mermaid state diagram written in the tag, and says why a bad one can't", async ({
    page,
    baseURL
  }) => {
    await docsPage(
      page,
      baseURL,
      `<auto-visualizer id="mermaid" style="height: 300px">
         <script type="text/mermaid">
           stateDiagram-v2
             [*] --> off
             off --> on : TOGGLE
             on --> off : TOGGLE
         </script>
       </auto-visualizer>
       <auto-visualizer id="flowchart" style="height: 120px">
         <script type="text/mermaid">flowchart LR
           A --> B</script>
       </auto-visualizer>`
    )
    const chart = page.locator("#mermaid")
    await expect(chart.getByRole("group", { name: "off", exact: true })).toHaveAttribute("aria-current", "true")
    await chart.getByRole("button", { name: "TOGGLE" }).first().click()
    await expect(chart.getByRole("group", { name: "on", exact: true })).toHaveAttribute("aria-current", "true")
    await expect(page.locator("#flowchart").getByRole("alert")).toContainText("Not a Mermaid state diagram")
  })

  test("opens in a named state with input and context, and walks through events that carry data", async ({
    page,
    baseURL
  }) => {
    const COUNTER = `import { createMachine } from "xstate"
export const counter = createMachine({
  id: "counter",
  initial: "idle",
  context: ({ input }) => ({ count: input.start, step: 1 }),
  states: {
    idle: { on: { START: { target: "running" } } },
    running: {
      on: {
        ADD: ({ context, event }) => ({ context: { ...context, count: context.count + event.by } }),
        CHECK: ({ context }) => (context.count === 13 && context.step === 5 ? { target: "right" } : { target: "wrong" })
      }
    },
    right: {},
    wrong: {}
  }
})`
    await docsPage(
      page,
      baseURL,
      `<auto-visualizer id="opened" state="running" input='{"start":10}' context='{"step":5}' style="height: 300px"
         walkthrough='[{"event":{"type":"ADD","by":3},"note":"add three"},{"event":"CHECK"}]'>
         <script type="text/typescript">${COUNTER}</script>
       </auto-visualizer>
       <auto-visualizer id="sent" events='["START",{"type":"ADD","by":3},"CHECK"]' input='{"start":10}'
         context='{"step":5}' style="height: 300px">
         <script type="text/typescript">${COUNTER}</script>
       </auto-visualizer>
       <auto-visualizer id="garbled" events='[{"by":3}]' input='{"start":10}' style="height: 120px">
         <script type="text/typescript">${COUNTER}</script>
       </auto-visualizer>
       <auto-visualizer id="lost" state="nowhere" style="height: 120px">
         <script type="text/typescript">${COUNTER}</script>
       </auto-visualizer>`
    )

    const chart = page.locator("#opened")
    await expect(chart.getByRole("group", { name: "running", exact: true })).toHaveAttribute("aria-current", "true")
    const bar = chart.getByRole("group", { name: "Walkthrough" })
    await bar.getByRole("button", { name: "Next step" }).click()
    await expect(bar).toContainText("ADD: add three")
    // count: input 10 + 3 from the event; step: 5 from the context attribute.
    await bar.getByRole("button", { name: "Next step" }).click()
    await expect(chart.getByRole("group", { name: "right", exact: true })).toHaveAttribute("aria-current", "true")

    // events as JSON: names and whole events, sent before the chart shows.
    await expect(page.locator("#sent").getByRole("group", { name: "right", exact: true })).toHaveAttribute(
      "aria-current",
      "true"
    )
    await expect(page.locator("#garbled").getByRole("alert")).toContainText(
      "The events attribute isn't a list of events"
    )

    await expect(page.locator("#lost").getByRole("alert")).toContainText(
      'No state "nowhere" in counter. Its states: idle, running, right, wrong'
    )
  })

  test("shows how often each event was taken, and the path a walkthrough took", async ({ page, baseURL }) => {
    await docsPage(
      page,
      baseURL,
      `<auto-visualizer id="counted" direction="down" style="height: 400px"
         counts='{"off":{"TOGGLE":35},"toggle.on":{"TOGGLE":0}}'
         walkthrough='[{"event":"TOGGLE","note":"switch it on"}]'>
         <script type="text/typescript">${TOGGLE}</script>
       </auto-visualizer>`
    )

    const chart = page.locator("#counted")
    // Counts match by state key (off) or full id (toggle.on), and read out with the event.
    const turnOn = chart.getByRole("button", { name: /^TOGGLE, taken 35 times/ })
    const turnOff = chart.getByRole("button", { name: /^TOGGLE, taken 0 times/ })
    await expect(turnOn).toContainText("35")
    await expect(turnOff).toContainText("0")
    await expect(turnOn).not.toHaveAccessibleName(/on the replayed path/)

    await chart.getByRole("group", { name: "Walkthrough" }).getByRole("button", { name: "Next step" }).click()
    await expect(turnOn).toHaveAccessibleName(/on the replayed path/)
    await expect(turnOff).not.toHaveAccessibleName(/on the replayed path/)
  })

  test("fits its height to the chart when the page sets none", async ({ page, baseURL }) => {
    await docsPage(
      page,
      baseURL,
      `<div style="width: 320px"><auto-visualizer id="fit"><script type="text/typescript">${TOGGLE}</script></auto-visualizer></div>`
    )
    const chart = page.locator("#fit")
    await expect(chart.getByRole("group", { name: "off", exact: true })).toBeVisible()
    // Not the 480px placeholder, and within the readable range.
    await expect.poll(async () => (await chart.boundingBox())?.height).toBeGreaterThanOrEqual(240)
    await expect.poll(async () => (await chart.boundingBox())?.height).not.toBe(480)
    expect((await chart.boundingBox())?.height).toBeLessThanOrEqual(720)
  })

  test.describe("on a phone", () => {
    test.use({ viewport: { width: 390, height: 800 }, hasTouch: true, isMobile: true })

    test("a tap pans to the state it enters, at the chart's size", async ({ page, baseURL }) => {
      await docsPage(
        page,
        baseURL,
        `<auto-visualizer id="phone" size="0.8" direction="right" definition='${JSON.stringify(RAILWAY)}'></auto-visualizer>`,
        `<meta name="viewport" content="width=device-width, initial-scale=1">`
      )
      const chart = page.locator("#phone")
      await expect.poll(() => zoomOf(chart)).toBeCloseTo(0.8)
      for (const state of ["fetchRate", "getBalance", "convert"]) {
        await chart.getByRole("button", { name: "ok" }).and(chart.locator(":enabled")).tap()
        await expect.poll(() => shows(chart, state), state).toBe(true)
      }
      expect(await zoomOf(chart)).toBeCloseTo(0.8)
    })

    test("a pinch zooms the chart, a swipe scrolls the page, a tap sends an event", async ({ page, baseURL }) => {
      await docsPage(
        page,
        baseURL,
        `<auto-visualizer id="phone" style="height: 500px">
           <script type="text/typescript">${TOGGLE}</script>
         </auto-visualizer>
         <div style="height: 2000px"></div>`,
        // As on any real docs site: without it, mobile Chromium lays the page out 980px wide and shrinks it.
        `<meta name="viewport" content="width=device-width, initial-scale=1">`
      )
      const chart = page.locator("#phone")
      await expect(chart.getByRole("group", { name: "off", exact: true })).toHaveAttribute("aria-current", "true")
      const box = await chart.boundingBox()
      if (box === null) throw new Error("the chart has no box")
      const centre = { x: box.x + box.width / 2, y: box.y + box.height / 2 }
      const viewport = chart.locator(".react-flow__viewport")
      const cdp = await page.context().newCDPSession(page)

      const before = await viewport.getAttribute("style")
      await cdp.send("Input.synthesizePinchGesture", { ...centre, scaleFactor: 1.5, gestureSourceType: "touch" })
      await expect.poll(() => viewport.getAttribute("style")).not.toBe(before)

      // Control first: a swipe on the plain page below the chart. Where the browser can't emulate a
      // touch scroll at all, there is nothing to compare the chart against.
      const swipe = (y: number) =>
        cdp.send("Input.synthesizeScrollGesture", { x: centre.x, y, yDistance: -300, gestureSourceType: "touch" })
      await swipe(box.y + box.height + 150)
      const scrolls = await expect
        .poll(() => page.evaluate(() => scrollY), { timeout: 3000 })
        .toBeGreaterThan(100)
        .then(() => true)
        .catch(() => false)
      if (scrolls) {
        await page.evaluate(() => scrollTo(0, 0))
        await swipe(centre.y)
        await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(100)
      } else {
        test.info().annotations.push({ type: "skipped", description: "this browser can't emulate a touch scroll" })
        console.warn("Touch scroll can't be emulated here: the swipe check was skipped.")
      }

      await chart.getByRole("button", { name: "TOGGLE" }).and(chart.locator(":enabled")).tap()
      await expect(chart.getByRole("group", { name: "on", exact: true })).toHaveAttribute("aria-current", "true")
    })
  })
})

/** A railway: six steps in a chain, each with an `err` exit to its own final state. */
const RAILWAY = (() => {
  const steps = ["validate", "fetchRate", "getBalance", "convert", "execute", "confirm"]
  const states = Object.fromEntries([
    ["done", { type: "final" }],
    ...steps.flatMap((step, i) => [
      [step, { on: { ok: { target: steps[i + 1] ?? "done" }, err: { target: `${step}Failed` } } }],
      [`${step}Failed`, { type: "final", tags: ["error"] }]
    ])
  ])
  return { id: "railway", initial: "validate", states }
})()

const TOGGLE_JSON = JSON.stringify({
  id: "toggle",
  initial: "off",
  states: { off: { on: { TOGGLE: { target: "on" } } }, on: { on: { TOGGLE: { target: "off" } } } }
})

test.describe("<auto-visualizer> with a MachineJSON definition", () => {
  test("draws and steps an inline definition, and charts that share one", async ({ page, baseURL }) => {
    await docsPage(
      page,
      baseURL,
      `<auto-visualizer id="inline" style="height: 300px"><script type="application/json">${TOGGLE_JSON}</script></auto-visualizer>
       <script type="application/json" id="shared">${TOGGLE_JSON}</script>
       <auto-visualizer id="a" definition="#shared" style="height: 300px"></auto-visualizer>
       <auto-visualizer id="b" definition="#shared" events="TOGGLE" style="height: 300px"></auto-visualizer>`
    )
    const inline = page.locator("#inline")
    await expect(inline.getByRole("group", { name: "off", exact: true })).toHaveAttribute("aria-current", "true")
    await inline.getByRole("button", { name: "TOGGLE" }).and(inline.locator(":enabled")).click()
    await expect(inline.getByRole("group", { name: "on", exact: true })).toHaveAttribute("aria-current", "true")
    // Two charts from one definition, each with its own simulation.
    await expect(page.locator("#a").getByRole("group", { name: "off", exact: true })).toHaveAttribute(
      "aria-current",
      "true"
    )
    await expect(page.locator("#b").getByRole("group", { name: "on", exact: true })).toHaveAttribute(
      "aria-current",
      "true"
    )
  })

  test("works on a page opened from disk, where a chart written as code says why it can't", async ({
    page,
    baseURL
  }, testInfo) => {
    const file = testInfo.outputPath("docs.html")
    const { writeFile } = await import("node:fs/promises")
    await writeFile(
      file,
      `<!doctype html><script type="module" src="${baseURL}/embed/embed.js"></script>
       <auto-visualizer id="json" style="height: 300px"><script type="application/json">${TOGGLE_JSON}</script></auto-visualizer>
       <auto-visualizer id="code" style="height: 200px"><script type="text/typescript">${TOGGLE}</script></auto-visualizer>`
    )
    await page.goto(`file://${file}`)
    const json = page.locator("#json")
    await expect(json.getByRole("group", { name: "off", exact: true })).toHaveAttribute("aria-current", "true")
    await json.getByRole("button", { name: "TOGGLE" }).and(json.locator(":enabled")).click()
    await expect(json.getByRole("group", { name: "on", exact: true })).toHaveAttribute("aria-current", "true")
    // Straight away, not after the 5 second timeout, and naming the cause.
    await expect(page.locator("#code").getByRole("alert")).toContainText("opened from disk", { timeout: 3000 })
  })

  // data: lets in the fonts the embed carries; 'none' blocks them too, so labels must fit in the fallback font.
  // Long labels, so a font measured narrower than it renders overflows past the padding.
  const LONG_JSON = JSON.stringify({
    id: "toggle",
    initial: "switched_off_and_waiting",
    states: {
      switched_off_and_waiting: { on: { FLIP_THE_WALL_SWITCH: { target: "switched_on_and_running" } } },
      switched_on_and_running: { on: { FLIP_THE_WALL_SWITCH: { target: "switched_off_and_waiting" } } }
    }
  })
  for (const fonts of ["data:", "'none'"]) {
    test(`is styled and drawn on a page whose CSP allows only its script, font-src ${fonts}`, async ({
      page,
      baseURL
    }, testInfo) => {
      // Like a sandboxed artifact or a locked-down docs site: scripts from the embed's origin, inline styles, and
      // nothing else, so a stylesheet fetched or a font loaded from the embed's origin is blocked. From disk, since
      // Chrome's local network checks refuse a loopback page Playwright fulfils itself.
      const csp = [
        "default-src 'none'",
        `script-src ${new URL(baseURL ?? "").origin}`,
        "style-src 'unsafe-inline'",
        "connect-src 'none'",
        `font-src ${fonts}`
      ].join("; ")
      const file = testInfo.outputPath("locked-down.html")
      const { writeFile } = await import("node:fs/promises")
      await writeFile(
        file,
        `<!doctype html><meta http-equiv="Content-Security-Policy" content="${csp}">
       <script type="module" src="${baseURL}/embed/embed.js"></script>
       <auto-visualizer id="json" style="height: 300px"><script type="application/json">${LONG_JSON}</script></auto-visualizer>`
      )
      const blocked: Array<string> = []
      page.on("requestfailed", (request) => blocked.push(request.url()))
      page.on("console", (message) => {
        const text = message.text()
        // Blocking the fonts is the point of the 'none' run.
        if (text.includes("Content Security Policy") && !text.includes("font-src")) blocked.push(text)
      })

      await page.goto(`file://${file}`)
      const chart = page.locator("#json")
      const off = chart.getByRole("group", { name: "switched_off_and_waiting", exact: true })
      await expect(off).toHaveAttribute("aria-current", "true")
      // Styled: React Flow positions nodes with its stylesheet, which now comes inside the script.
      await expect(chart.locator(".react-flow__node").first()).toHaveCSS("position", "absolute")
      await chart.getByRole("button", { name: "FLIP_THE_WALL_SWITCH" }).and(chart.locator(":enabled")).click()
      await expect(chart.getByRole("group", { name: "switched_on_and_running", exact: true })).toHaveAttribute(
        "aria-current",
        "true"
      )
      // Measured in the font that rendered: no state name cut short, no pill text spilling out.
      const overflowing = await chart
        .locator(".truncate, .whitespace-nowrap")
        .evaluateAll((all) => all.filter((el) => el.scrollWidth > el.clientWidth).map((el) => el.textContent))
      expect(overflowing).toEqual([])
      expect(blocked).toEqual([])
    })
  }
})

/** The element once its chart has loaded: the method a docs build calls from a headless browser. */
type Exporting = HTMLElement & {
  toAnimatedSvg(options: { title: string; direction?: "right" | "down" }): Promise<string>
}

test.describe("<auto-visualizer> layout, links and export", () => {
  test("goes full screen and back, the chart refitted to each size", async ({ page, baseURL }) => {
    await docsPage(
      page,
      baseURL,
      `<auto-visualizer id="json" src="/toggle.machine.json" style="height: 300px"></auto-visualizer>`
    )
    const chart = page.locator("#json")
    const off = chart.getByRole("group", { name: "off", exact: true })
    await expect(off).toBeVisible()
    const small = await off.boundingBox()

    await chart.getByRole("button", { name: "Full screen", exact: true }).click()
    await expect.poll(() => page.evaluate(() => document.fullscreenElement?.id)).toBe("json")
    // Refitted to the bigger box: the state grows.
    await expect.poll(async () => (await off.boundingBox())?.width ?? 0).toBeGreaterThan(small?.width ?? 0)

    await chart.getByRole("button", { name: "Exit full screen" }).click()
    await expect.poll(() => page.evaluate(() => document.fullscreenElement)).toBeNull()
    await expect(chart).toHaveCSS("height", "300px")
  })

  test("lays a long chain out top to bottom in a wide column", async ({ page, baseURL }) => {
    await docsPage(
      page,
      baseURL,
      `<div style="width: 1100px"><auto-visualizer id="chain" definition='${JSON.stringify(RAILWAY)}'></auto-visualizer></div>`
    )
    const chart = page.locator("#chain")
    const first = await chart.getByRole("group", { name: "validate", exact: true }).boundingBox()
    const last = await chart.getByRole("group", { name: "confirm", exact: true }).boundingBox()
    if (first === null || last === null) throw new Error("the states have no box")
    expect(last.y - first.y).toBeGreaterThan(Math.abs(last.x - first.x))
  })

  test("size picks between the whole chart, a fixed zoom and readable labels", async ({ page, baseURL }) => {
    const walkthrough = JSON.stringify(Array.from({ length: 6 }, () => ({ event: "ok" })))
    const chart = (id: string, width: number, size: string) =>
      `<div style="width: ${width}px"><auto-visualizer id="${id}" direction="right" ${size}
         definition='${JSON.stringify(RAILWAY)}' walkthrough='${walkthrough}'></auto-visualizer></div>`
    await docsPage(
      page,
      baseURL,
      chart("default", 1100, "") + chart("fit", 200, 'size="fit"') + chart("fixed", 700, 'size="0.8"')
    )
    await expect.poll(() => zoomOf(page.locator("#default"))).toBeCloseTo(0.6)

    const fit = page.locator("#fit")
    await fit.scrollIntoViewIfNeeded()
    await expect.poll(() => zoomOf(fit)).toBeLessThan(0.1)
    await expect.poll(() => shows(fit, "validate")).toBe(true)
    await expect.poll(() => shows(fit, "confirm")).toBe(true)

    const fixed = page.locator("#fixed")
    await fixed.scrollIntoViewIfNeeded()
    await expect.poll(() => zoomOf(fixed)).toBeCloseTo(0.8)
    await expect.poll(() => shows(fixed, "validate")).toBe(true)
    expect(await shows(fixed, "confirm")).toBe(false)

    // Full screen shows the whole chart, and leaving it returns to the size.
    await fixed.getByRole("button", { name: "Full screen", exact: true }).click()
    await expect.poll(() => shows(fixed, "confirm")).toBe(true)
    await fixed.getByRole("button", { name: "Exit full screen" }).click()
    await expect.poll(() => zoomOf(fixed)).toBeCloseTo(0.8)

    // A step pans to the state it enters, at the same zoom.
    const next = fixed.getByRole("button", { name: "Next step" })
    for (let i = 0; i < 5; i++) await next.click()
    await expect.poll(() => shows(fixed, "confirm")).toBe(true)
    expect(await zoomOf(fixed)).toBeCloseTo(0.8)

    await fixed.evaluate((element) => element.setAttribute("size", "fit"))
    await expect.poll(() => shows(fixed, "validate")).toBe(true)
    await expect.poll(() => shows(fixed, "confirm")).toBe(true)
  })

  test("follows the region that moved", async ({ page, baseURL }) => {
    const steps = ["one", "two", "three", "four", "five", "six"]
    const regions = {
      id: "regions",
      type: "parallel",
      states: {
        still: { initial: "waiting", states: { waiting: {} } },
        moving: {
          initial: "one",
          states: Object.fromEntries(
            steps.map((step, i) => [step, steps[i + 1] ? { on: { NEXT: { target: steps[i + 1] } } } : {}])
          )
        }
      }
    }
    await docsPage(
      page,
      baseURL,
      `<div style="width: 600px"><auto-visualizer id="regions" direction="right" size="0.8" style="height: 500px"
         definition='${JSON.stringify(regions)}'
         walkthrough='${JSON.stringify(steps.slice(1).map(() => ({ event: "NEXT" })))}'></auto-visualizer></div>`
    )
    const chart = page.locator("#regions")
    for (const step of steps.slice(1)) {
      await chart.getByRole("button", { name: "Next step" }).click()
      await expect(chart.getByRole("group", { name: step, exact: true })).toHaveAttribute("aria-current", "true")
      await expect.poll(() => shows(chart, step), step).toBe(true)
    }
  })

  test("fits below one percent, and the fit button keeps to it", async ({ page, baseURL }) => {
    // 118px leaves the chart 2px between the toolbars.
    await docsPage(
      page,
      baseURL,
      `<auto-visualizer id="tiny" size="fit" direction="down" style="height: 118px" definition='${JSON.stringify(RAILWAY)}'></auto-visualizer>`
    )
    const chart = page.locator("#tiny")
    await expect.poll(() => zoomOf(chart)).toBeLessThan(0.01)
    await chart.getByRole("button", { name: "Fit to screen" }).click()
    // Past the button's 250ms animation.
    await page.waitForTimeout(400)
    expect(await zoomOf(chart)).toBeLessThan(0.01)
  })

  test("gives every event its own space: no pill covers another pill or a state", async ({ page, baseURL }) => {
    const checkout = {
      id: "checkout",
      initial: "idle",
      states: {
        idle: { on: { ADD_ITEM: { target: "cart" } } },
        cart: { on: { CHECKOUT: { target: "address" }, EMPTY: { target: "idle" } } },
        address: { on: { SUBMIT: { target: "payment" } } },
        payment: { on: { PAID: { target: "confirmed" }, FAIL: { target: "declined" } } },
        declined: { on: { RETRY: { target: "payment" }, CANCEL: { target: "cart" }, REFUND: { target: "refund" } } },
        refund: {},
        confirmed: { type: "final" }
      }
    }
    await docsPage(
      page,
      baseURL,
      `<auto-visualizer id="toggle" style="height: 400px"><script type="application/json">${TOGGLE_JSON}</script></auto-visualizer>
       <auto-visualizer id="checkout" direction="right" style="height: 600px" definition='${JSON.stringify(checkout)}'></auto-visualizer>`
    )
    for (const [id, count] of [
      ["#toggle", 4],
      ["#checkout", 16]
    ] as const) {
      const chart = page.locator(id)
      // Leaf states (a parent's node lets clicks through to what it holds) and every pill.
      const boxes = chart.locator(
        ".react-flow__node:not([style*='pointer-events: none']), .react-flow__edgelabel-renderer button"
      )
      await expect(boxes.first()).toBeVisible()
      const rects = await boxes.evaluateAll((elements) =>
        elements.map((element) => element.getBoundingClientRect().toJSON())
      )
      expect(rects).toHaveLength(count)
      for (const [i, a] of rects.entries())
        for (const b of rects.slice(i + 1))
          expect(
            a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom,
            `${JSON.stringify(a)} overlaps ${JSON.stringify(b)}`
          ).toBe(false)
    }
  })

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
    await expect(payment).toHaveCSS("border-color", "rgb(139, 92, 246)")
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

  test("resumes a persisted snapshot, and says why one doesn't fit", async ({ page, baseURL }) => {
    const ON = JSON.stringify({ status: "active", value: "on", context: {}, children: {}, historyValue: {} })
    const NOWHERE = JSON.stringify({ status: "active", value: "nowhere", context: {}, children: {} })
    await docsPage(
      page,
      baseURL,
      `<auto-visualizer id="resumed" style="height: 300px" snapshot='${ON}'>
         <script type="application/json">${TOGGLE_JSON}</script></auto-visualizer>
       <auto-visualizer id="misfit" style="height: 120px" snapshot='${NOWHERE}'>
         <script type="application/json">${TOGGLE_JSON}</script></auto-visualizer>`
    )
    const chart = page.locator("#resumed")
    await expect(chart.getByRole("group", { name: "on", exact: true })).toHaveAttribute("aria-current", "true")
    await chart.getByRole("button", { name: "TOGGLE" }).and(chart.locator(":enabled")).first().click()
    await expect(chart.getByRole("group", { name: "off", exact: true })).toHaveAttribute("aria-current", "true")
    await expect(page.locator("#misfit").getByRole("alert")).toContainText("The snapshot can't be restored")
  })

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
    // The machine's name bar sits above its states, not over the first one (top to bottom puts a state at the top).
    const header =
      /<rect x="[\d.-]+" y="([\d.-]+)" width="[\d.-]+" height="([\d.-]+)" rx="6" fill="var\(--header\)"/.exec(svg)
    const stateTops = [...svg.matchAll(/<rect x="[\d.-]+" y="([\d.-]+)"[^>]*fill="var\(--node\)"/g)].map((m) =>
      Number(m[1])
    )
    expect(header, "the name bar").not.toBeNull()
    expect(Math.min(...stateTops)).toBeGreaterThanOrEqual(Number(header?.[1]) + Number(header?.[2]))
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

interface Narrating extends HTMLElement {
  narrate?: (step: { index: number; text: string }) => Promise<undefined>
  getSteps(): Array<{ index: number; event: string; note: string; text: string }>
  told?: Array<string>
  finish?: () => void
}

test.describe("<auto-visualizer> narration", () => {
  test("announces each step, lists the steps, and autoplay waits for the narrator", async ({ page, baseURL }) => {
    await docsPage(
      page,
      baseURL,
      `<auto-visualizer id="told" style="height: 300px" walkthrough='[{"event":"TOGGLE","note":"switch it on"},{"event":"TOGGLE"}]'>
         <script type="application/json">${TOGGLE_JSON}</script></auto-visualizer>`
    )
    const chart = page.locator("#told")
    await expect(chart.getByRole("group", { name: "off", exact: true })).toHaveAttribute("aria-current", "true")
    expect(await chart.evaluate((element: Narrating) => element.getSteps())).toEqual([
      { index: 1, event: "TOGGLE", note: "switch it on", text: "switch it on" },
      { index: 2, event: "TOGGLE", note: "", text: "TOGGLE" }
    ])

    // The narrator answers when the test says so: autoplay holds each step until then.
    await chart.evaluate((element: Narrating) => {
      const told: Array<string> = []
      const pending: Array<() => void> = []
      element.told = told
      element.finish = () => pending.shift()?.()
      element.addEventListener("step", (event) => {
        if (event instanceof CustomEvent) told.push(`step ${event.detail.index}`)
      })
      element.narrate = (step) =>
        new Promise((resolve) => {
          told.push(`narrate ${step.text}`)
          pending.push(() => resolve(undefined))
        })
    })
    const told = () => chart.evaluate((element: Narrating) => element.told)
    const bar = chart.getByRole("group", { name: "Walkthrough" })
    await bar.getByRole("button", { name: "Play" }).click()
    await expect.poll(told).toEqual(["step 1", "narrate switch it on"])
    // Well past the 1.8s a silent step waits: still on step 1.
    await page.waitForTimeout(2500)
    await expect(bar).toContainText("1/2")
    await chart.evaluate((element: Narrating) => element.finish?.())
    await expect.poll(told).toEqual(["step 1", "narrate switch it on", "step 2", "narrate TOGGLE"])
    await expect(bar).toContainText("2/2")
  })

  test("a narrator that throws doesn't stop autoplay", async ({ page, baseURL }) => {
    await docsPage(
      page,
      baseURL,
      `<auto-visualizer id="unvoiced" style="height: 300px" walkthrough='[{"event":"TOGGLE"},{"event":"TOGGLE"}]'>
         <script type="application/json">${TOGGLE_JSON}</script></auto-visualizer>`
    )
    const chart = page.locator("#unvoiced")
    await expect(chart.getByRole("group", { name: "off", exact: true })).toHaveAttribute("aria-current", "true")
    await chart.evaluate((element: Narrating) => {
      element.narrate = () => {
        throw new Error("no voice")
      }
    })
    const bar = chart.getByRole("group", { name: "Walkthrough" })
    await bar.getByRole("button", { name: "Play" }).click()
    await expect(bar).toContainText("2/2", { timeout: 8000 })
  })
})
