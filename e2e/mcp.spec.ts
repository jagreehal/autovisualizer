import { expect, test } from "./fixtures"

const LIGHT = {
  id: "light",
  initial: "off",
  states: { off: { on: { TOGGLE: { target: "on" } } }, on: { on: { TOGGLE: { target: "off" } } }, broken: {} }
}

/** What a call carries: nothing, or a tool's name and arguments. */
interface Params {
  name?: string
  uri?: string
  arguments?: {
    definition:
      | typeof LIGHT
      | { id: string; initial: string; states: Record<string, { entry?: Record<string, string> }> }
    base?: { id: string; initial: string; states: Record<string, Record<string, never>> }
    walkthrough?: ReadonlyArray<{ event: string; note?: string }>
    details?: Record<string, number | string>
    stateDetails?: Record<string, Record<string, number>>
    preset?: string
  }
}

test.describe("The app as an MCP server", () => {
  const call = (request: import("@playwright/test").APIRequestContext, method: string, params: Params) =>
    request
      .post("/mcp", {
        headers: { accept: "application/json, text/event-stream" },
        data: { jsonrpc: "2.0", id: 1, method, params }
      })
      .then((response) => response.text())

  test("show-statechart answers with the chart to draw and what it found", async ({ request }) => {
    expect(await call(request, "tools/list", {})).toContain('"name":"show-statechart"')

    const shown = await call(request, "tools/call", { name: "show-statechart", arguments: { definition: LIGHT } })
    expect(shown).toContain("ui://views/statechart.html")
    // The chart in words, so a host that draws no view still has all of it.
    expect(shown).toContain(
      "Statechart of light: 3 states and 2 transitions. It starts in off. Nothing leads to broken."
    )
    expect(shown).toContain("off: TOGGLE goes to on.")

    // The chart itself is a resource a host draws in the conversation.
    expect(await call(request, "resources/list", {})).toContain("text/html;profile=mcp-app")
  })

  test("show-statechart takes a tour, an earlier version, details and a look, and hands them to the chart", async ({
    request
  }) => {
    const shown = await call(request, "tools/call", {
      name: "show-statechart",
      arguments: {
        definition: LIGHT,
        base: { id: "light", initial: "off", states: { off: {} } },
        walkthrough: [{ event: "TOGGLE", note: "The light comes on." }],
        details: { order: 42 },
        stateDetails: { on: { took: 340 } },
        preset: "ink"
      }
    })
    expect(shown).not.toContain('"isError":true')
    for (const part of [
      '"walkthrough":[{"event":"TOGGLE","note":"The light comes on."}]',
      '"preset":"ink"',
      '"details":{"order":42}',
      '"stateDetails":{"on":{"took":340}}',
      '"base":{'
    ])
      expect(shown.replaceAll("\\", "")).toContain(part)
  })

  for (const host of ["opens", "declines", "has no way to open"])
    test(`a link in a conversation whose host ${host} links shows its address, and leaves the chart where it is`, async ({
      page,
      request
    }) => {
      const answer = async (method: string, params: Params) =>
        JSON.parse((await call(request, method, params)).split("data: ")[1] ?? "").result
      const result = await answer("tools/call", {
        name: "show-statechart",
        arguments: { definition: LIGHT, details: { trace: "https://traces.example.com/4bf92f35" } }
      })
      const { contents } = await answer("resources/read", { uri: "ui://views/statechart.html" })
      await page.route("**/host", (route) =>
        route.fulfill({ contentType: "text/html", body: '<!doctype html><link rel="icon" href="data:,">' })
      )
      // A made-up page may not load from this machine's address, so the test hands the view its files.
      await page.route(/\/(_mcp-use|assets)\//, async (route) => route.fulfill({ response: await route.fetch() }))
      await page.goto("/host")
      // A conversation as a host runs it: the view in a sandbox that opens no windows, talking by message.
      await page.evaluate(
        ({ html, result, host }) => {
          const view = document.createElement("iframe")
          view.sandbox.add("allow-scripts")
          view.style.cssText = "width: 700px; height: 600px"
          const reply = <Result>(id: number, result: Result) =>
            view.contentWindow?.postMessage({ jsonrpc: "2.0", id, result }, "*")
          const notify = <Params>(method: string, params: Params) =>
            view.contentWindow?.postMessage({ jsonrpc: "2.0", method, params }, "*")
          window.addEventListener("message", ({ data }) => {
            if (data.method === "ui/initialize")
              reply(data.id, {
                protocolVersion: data.params.protocolVersion,
                hostInfo: { name: "host", version: "1" },
                hostCapabilities: host === "has no way to open" ? {} : { openLinks: {} },
                hostContext: { theme: "light" }
              })
            if (data.method === "ui/notifications/initialized") {
              notify("ui/notifications/tool-input", { arguments: {} })
              notify("ui/notifications/tool-result", result)
            }
            if (data.method === "ui/open-link") {
              document.title = data.params.url
              reply(data.id, { isError: host === "declines" })
            }
          })
          view.srcdoc = html
          document.body.append(view)
        },
        { html: contents[0].text, result, host }
      )
      const view = page.frameLocator("iframe")
      await view.getByRole("button", { name: "TOGGLE" }).and(view.locator(":enabled")).first().click()
      const on = view.getByRole("group", { name: "on", exact: true })
      await expect(on).toHaveAttribute("aria-current", "true")
      const trace = "https://traces.example.com/4bf92f35"
      await view.getByRole("link", { name: trace }).click()
      await expect(view.getByText(trace)).toHaveCount(2)
      if (host !== "has no way to open") await expect(page).toHaveTitle(trace)
      await expect(on).toHaveAttribute("aria-current", "true")
    })

  test("show-statechart counts states with no incident transitions", async ({ request }) => {
    const shown = await call(request, "tools/call", { name: "show-statechart", arguments: { definition: LIGHT } })
    expect(shown).toContain('"states":3')
  })

  test("show-statechart rejects an earlier version whose initial state does not exist", async ({ request }) => {
    const shown = await call(request, "tools/call", {
      name: "show-statechart",
      arguments: {
        definition: LIGHT,
        base: { id: "light", initial: "missing", states: { off: {} } }
      }
    })
    expect(shown).toContain('"isError":true')
    expect(shown).toContain("Invalid initial state")
  })

  test("a definition that carries code is refused, not run", async ({ request }) => {
    const definition = { id: "x", initial: "a", states: { a: { entry: { "@code": "() => {}" } } } }
    const refused = await call(request, "tools/call", { name: "show-statechart", arguments: { definition } })
    expect(refused).toContain('"isError":true')
    expect(refused).toContain("Send the machine as data only")
  })
})
