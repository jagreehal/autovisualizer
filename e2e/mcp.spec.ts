import { expect, test } from "./fixtures"

const LIGHT = {
  id: "light",
  initial: "off",
  states: { off: { on: { TOGGLE: { target: "on" } } }, on: { on: { TOGGLE: { target: "off" } } }, broken: {} }
}

/** What a call carries: nothing, or a tool's name and arguments. */
interface Params {
  name?: string
  arguments?: {
    definition:
      | typeof LIGHT
      | { id: string; initial: string; states: Record<string, { entry?: Record<string, string> }> }
    base?: { id: string; initial: string; states: Record<string, Record<string, never>> }
    walkthrough?: ReadonlyArray<{ event: string; note?: string }>
    details?: Record<string, number>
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
