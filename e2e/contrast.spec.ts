import { expect, test } from "./fixtures"

import type { Locator, Page } from "@playwright/test"

/**
 * Contrast, measured in the browser: every preset in light and dark, through what a reader does to a chart. Each
 * chart reports on itself with `checkContrast()`, so this is also what a page runs to test a theme of its own.
 */
const MACHINE = {
  id: "order",
  initial: "cart",
  states: {
    cart: {
      entry: [{ type: "loadCart" }],
      exit: [{ type: "saveCart" }],
      on: { CHECKOUT: [{ target: "payment", guard: { type: "hasItems" } }, { target: "empty" }] }
    },
    empty: { on: { ADD: { target: "cart" } } },
    payment: {
      initial: "card",
      on: { CANCEL: { target: "cart" } },
      states: {
        card: { on: { PAY: { target: "processing" } } },
        processing: {
          invoke: [{ src: "charge", id: "charge" }],
          on: { OK: { target: "#order.done" }, DECLINED: { target: "#order.failed" } }
        }
      }
    },
    orphan: { on: { GO: { target: "cart" } } },
    // Colours an analyzer picks, as light and as dark as they come.
    retry: { description: "charge(total)?", tags: ["color:orange"], on: { GO: { target: "note" } } },
    note: { description: "log(total)", tags: ["color:yellow", "shape:hexagon"], on: { GO: { target: "defer" } } },
    defer: { description: "file.close()", tags: ["color:#1e3a8a"], on: { GO: { target: "retry" } } },
    done: { type: "final" },
    failed: { type: "final", tags: ["error"] }
  }
}
/** The machine before a change: no way out of payment, and a state since removed. */
const BEFORE = {
  ...MACHINE,
  states: {
    ...MACHINE.states,
    payment: { ...MACHINE.states.payment, on: {} },
    legacy: { on: { GO: { target: "cart" } } }
  }
}
/** A machine from code: its guards are read from the source and drawn under the event, and a state is described. */
const CODED = `import { createMachine } from "xstate"
export const door = createMachine({
  id: "door",
  initial: "closed",
  context: { tries: 0 },
  states: {
    closed: {
      description: "Waits for a code",
      on: {
        ENTER: ({ context }) => {
          if (context.tries >= 2) return { target: "locked" }
          return { target: "open", context: { tries: context.tries + 1 } }
        }
      }
    },
    open: { description: "Anyone can walk in", on: { CLOSE: { target: "closed" } } },
    locked: { type: "final" }
  }
})`

const PRESETS = ["pine", "ink", "paper", "blueprint", "contrast", "mono", "dusk", "ocean", "rose"]

interface Mark {
  kind: string
  label: string
  foreground: string
  background: string
  ratio: number
  required: number
}
type Checking = HTMLElement & { checkContrast(only?: "all" | "failing"): Array<Mark> }

const json = (machine: typeof MACHINE) => `<script type="application/json">${JSON.stringify(machine)}</script>`

async function charts(page: Page, baseURL: string | undefined, attributes: string, head = "") {
  const docs = new URL(baseURL ?? "")
  docs.hostname = "127.0.0.1"
  // Tall enough to show every chart: one below the fold waits to be scrolled to before it draws.
  await page.setViewportSize({ width: 1300, height: 2400 })
  await page.route("**/favicon.ico", (route) => route.fulfill({ status: 204 }))
  await page.goto(`${docs.origin}/embed/custom-elements.json`)
  const walk = JSON.stringify([
    { event: "CHECKOUT", note: "the cart has items, so take payment" },
    { event: "PAY", note: "charge the card" }
  ])
  const chart = (id: string, more: string) =>
    `<auto-visualizer id="${id}" ${attributes} ${more} style="height: 460px; display: block">${json(MACHINE)}</auto-visualizer>`
  await page.evaluate(
    ([html, extraHead, embed]) => {
      document.head.insertAdjacentHTML("beforeend", extraHead)
      document.body.innerHTML = html
      const script = document.createElement("script")
      script.type = "module"
      script.src = embed
      document.head.append(script)
    },
    [
      `<script type="application/json" id="before">${JSON.stringify(BEFORE)}</script>` +
        chart("plain", "") +
        chart(
          "walk",
          `walkthrough='${walk}' caption="Checkout" details='{"order":42,"site":"https://example.com"}' state-details='{"cart":{"took":"3s"}}'`
        ) +
        chart("stepped", `events="CHECKOUT PAY DECLINED"`) +
        `<auto-visualizer id="coded" ${attributes} events="ENTER" style="height: 460px; display: block"><script type="text/typescript">${CODED}</script></auto-visualizer>` +
        `<auto-visualizer id="changed" ${attributes} base="#before" definition='${JSON.stringify(MACHINE)}' style="height: 460px; display: block"></auto-visualizer>`,
      head,
      `${baseURL}/embed/embed.js`
    ] as const
  )
  for (const id of ["plain", "walk", "stepped", "changed"])
    await expect(page.locator(`#${id}`).getByRole("group", { name: "cart", exact: true })).toBeVisible()
  await expect(page.locator("#coded").getByRole("group", { name: "open", exact: true })).toHaveAttribute(
    "aria-current",
    "true"
  )
}

const failing = (chart: Locator) => chart.evaluate((element: Checking) => element.checkContrast())

/** What a reader does to a chart, with its contrast checked after each. */
async function expectReadable(page: Page) {
  const chart = (id: string) => page.locator(`#${id}`)
  for (const id of ["plain", "walk", "stepped", "changed", "coded"]) expect(await failing(chart(id)), id).toEqual([])

  await chart("walk").getByRole("button", { name: "Next step" }).click()
  await expect(chart("walk").getByRole("group", { name: "payment", exact: true })).toHaveAttribute(
    "aria-current",
    "true"
  )
  expect(await failing(chart("walk")), "a step in").toEqual([])

  await chart("plain").getByRole("group", { name: "cart", exact: true }).hover()
  expect(await failing(chart("plain")), "a state under the pointer").toEqual([])
  await chart("plain")
    .getByRole("button", { name: /^CANCEL/ })
    .first()
    .hover()
  expect(await failing(chart("plain")), "a transition under the pointer").toEqual([])
  await chart("plain").getByRole("button", { name: "Fit to screen" }).hover()
  // Once its colour has faded in.
  await expect.poll(() => failing(chart("plain")), "a control under the pointer").toEqual([])

  await chart("stepped").getByRole("group", { name: "failed", exact: true }).focus()
  await page.keyboard.press("ArrowLeft")
  expect(await failing(chart("stepped")), "a state with the keyboard on it").toEqual([])

  await chart("plain").getByRole("button", { name: /^Key/ }).click()
  // Faded in, not part way.
  await expect(chart("plain").getByRole("dialog")).toHaveCSS("opacity", "1")
  await page.waitForFunction(() => document.getAnimations().length === 0)
  // Once the last tooltip has faded out.
  await expect.poll(() => failing(chart("plain")), "the key open").toEqual([])
  await page.keyboard.press("Escape")
  await expect(chart("plain").getByRole("dialog")).toBeHidden()
  await chart("plain")
    .getByRole("button", { name: /^Paths/ })
    .click()
  await expect(chart("plain").getByRole("dialog")).toHaveCSS("opacity", "1")
  await page.waitForFunction(() => document.getAnimations().length === 0)
  await expect.poll(() => failing(chart("plain")), "the paths open").toEqual([])
}

test.describe("contrast", () => {
  for (const preset of PRESETS)
    for (const theme of ["light", "dark"])
      test(`${preset} in ${theme} keeps text at 4.5:1 and lines at 3:1`, async ({ page, baseURL }) => {
        await charts(page, baseURL, `preset="${preset}" theme="${theme}"`)
        // The check sees the chart: a few hundred marks, not none.
        const all = await page.locator("#plain").evaluate((element: Checking) => element.checkContrast("all").length)
        expect(all).toBeGreaterThan(40)
        await expectReadable(page)
      })

  // shadcn/ui's own default theme, and one whose accent is too pale to draw with as it is.
  const SITES = {
    neutral: [
      "--background:oklch(1 0 0);--foreground:oklch(0.145 0 0);--card:oklch(1 0 0);--card-foreground:oklch(0.145 0 0);--muted-foreground:oklch(0.556 0 0);--primary:oklch(0.205 0 0);--radius:0.625rem",
      "--background:oklch(0.145 0 0);--foreground:oklch(0.985 0 0);--card:oklch(0.205 0 0);--card-foreground:oklch(0.985 0 0);--muted-foreground:oklch(0.708 0 0);--primary:oklch(0.922 0 0)"
    ],
    yellow: [
      "--background:oklch(0.98 0.02 95);--foreground:oklch(0.25 0.03 95);--card:oklch(1 0 0);--card-foreground:oklch(0.25 0.03 95);--muted-foreground:oklch(0.65 0.04 95);--primary:oklch(0.85 0.17 95);--radius:0rem",
      "--background:oklch(0.2 0.02 95);--foreground:oklch(0.95 0.02 95);--card:oklch(0.26 0.02 95);--card-foreground:oklch(0.95 0.02 95);--muted-foreground:oklch(0.5 0.03 95);--primary:oklch(0.45 0.1 95)"
    ]
  }
  for (const [site, [light, dark]] of Object.entries(SITES))
    for (const scheme of ["light", "dark"])
      test(`preset="shadcn" on a ${site} site in ${scheme} is readable in the site's colours`, async ({
        page,
        baseURL
      }) => {
        // The reader's system says the opposite: the site's own scheme is the one that counts.
        await page.emulateMedia({ colorScheme: scheme === "dark" ? "light" : "dark" })
        const css = `<style>:root{${light}} .dark{${dark}}</style>`
        await charts(page, baseURL, `preset="shadcn"`, css)
        // Switched as a site switches it, with the charts already drawn.
        await page.evaluate((isDark) => document.documentElement.classList.toggle("dark", isDark), scheme === "dark")
        await expect(page.locator("#plain").getByRole("figure")).toHaveCSS("color-scheme", scheme)
        await expectReadable(page)
        const [chart, body] = await page.evaluate(() => {
          const probe = document.body.appendChild(document.createElement("p"))
          probe.style.backgroundColor = "var(--background)"
          const figure = document
            .querySelector("#plain [data-mountly-embed-root]")
            ?.shadowRoot?.querySelector("figure,[role=figure]")
          return [figure, probe].map((element) => element && getComputedStyle(element).backgroundColor)
        })
        expect(chart).toBe(body)
      })

  test("a page's own theme is judged the same way, and a weak one is named", async ({ page, baseURL }) => {
    await charts(page, baseURL, `theme="light"`, `<style>#plain { --autoviz-edge: #d9dedc; }</style>`)
    const weak = await failing(page.locator("#plain"))
    expect(weak.length).toBeGreaterThan(0)
    expect(weak.every((mark) => mark.kind === "line" || mark.kind === "outline")).toBe(true)
    expect(weak[0]).toMatchObject({ foreground: "#d9dedc", required: 3 })
    // The chart beside it, left alone, is fine.
    expect(await failing(page.locator("#walk"))).toEqual([])
  })
})
