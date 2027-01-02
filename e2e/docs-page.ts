import { readFile } from "node:fs/promises"

import type { Locator, Page } from "@playwright/test"

/**
 * A docs page on another origin: the same server under 127.0.0.1 instead of localhost. It must be
 * a real loopback page, or Chrome's local network checks block the embed. `body` is its HTML.
 */
export async function docsPage(page: Page, baseURL: string | undefined, body: string, head = "") {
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
      // Until it has run, the tag has no methods for a test to call.
      const ran = new Promise((resolve) => ["load", "error"].forEach((end) => script.addEventListener(end, resolve)))
      document.head.append(script)
      return ran.then(() => undefined)
    },
    [body, head, `${baseURL}/embed/embed.js`] as const
  )
}

/** The zoom a chart is drawn at. */
export const zoomOf = (chart: Locator) =>
  chart.locator(".react-flow__viewport").evaluate((element) => new DOMMatrix(getComputedStyle(element).transform).a)

/** Whether a state's box is within the sides of its chart. */
export async function shows(chart: Locator, state: string) {
  const canvas = await chart.locator(".react-flow").boundingBox()
  const box = await chart.getByRole("group", { name: state, exact: true }).boundingBox()
  if (canvas === null || box === null) throw new Error(`${state} has no box`)
  return box.x >= canvas.x && box.x + box.width <= canvas.x + canvas.width
}

export const RAILWAY = (() => {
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

export const TOGGLE_JSON = JSON.stringify({
  id: "toggle",
  initial: "off",
  states: { off: { on: { TOGGLE: { target: "on" } } }, on: { on: { TOGGLE: { target: "off" } } } }
})
