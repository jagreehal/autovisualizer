# Agents: WebMCP and the MCP app

Two ways to hand a chart to a model: as tools a browser's agent can call on your page, and as an MCP app that draws the chart in a conversation.

## For the browser's agent, with WebMCP

Add `tools` and a chart offers itself to the browser's agent through [WebMCP](https://webmachinelearning.github.io/webmcp/): one tool reads where the machine is, what it accepts and every transition with its condition; the other sends an event and reports where the machine went. The reader watches the chart move as the agent steps it. Tools are named after the element's `id` (`statechart-checkout-read`, `statechart-checkout-send`), and go when the chart leaves the page. It works through `window.toolManager` and, in versions of Chrome before it, `document.modelContext`. In a browser without WebMCP, `tools` does nothing.

```html
<auto-visualizer id="checkout" tools src="/machines/checkout.machine.json"></auto-visualizer>
```

Both tools answer with the same report:

| Field | |
| --- | --- |
| `machine` | The machine's id. |
| `active` | Ids of the states the machine is in. |
| `accepts` | Events the machine takes from here. |
| `context` | The machine's context, as an object. |
| `done` | Whether the machine reached a final state. |
| `transitions` | Every transition drawn: `from`, `event`, `to`, `when` for the condition it is taken under, and `description` for what its author says the event means. |

The send tool adds `handled`. It is false when no state took the event. For a chart following a live actor, `handled` says whether the machine was accepting the event when it was sent.

Describe a transition (`ADD_ITEM: { target: "cart", description: "Add an item to the cart." }`) and the agent reads what the event is for. The MCP app's text and `describe()` include it too.

Both tools mark their output as untrusted. Machine ids, event names and context come from the page, so an agent should treat them as content to read.

## In a conversation, as an MCP app

The app is also an MCP server, built with [mcp-use](https://mcp-use.com) and served by the app itself at `/mcp`. Its one tool, `show-statechart`, takes a machine as XState MachineJSON and answers with the chart, drawn in the conversation by hosts that show MCP Apps (ChatGPT, Claude), where the reader steps through it. The model gets back what the chart found: the states, the transitions, and any state nothing leads to.

The hosted endpoint is `https://auto-visualizer.vercel.app/mcp`. To run it locally:

```bash
pnpm dev                                   # the app, and its MCP endpoint at http://localhost:3000/mcp
npx mcp-use client connect local http://localhost:3000/mcp
npx mcp-use client local tools call show-statechart '{"definition":{"id":"light","initial":"off","states":{"off":{"on":{"TOGGLE":{"target":"on"}}},"on":{"on":{"TOGGLE":{"target":"off"}}}}}}'
```

`show-statechart` takes:

| Input | |
| --- | --- |
| `definition` | The machine as XState MachineJSON. Required. |
| `state` | The state to open in, as its path: `payment.processing`. |
| `events` | Event types to send before the chart shows, in order. |
| `caption` | A line under the chart saying what it shows. |
| `details` | What is known about the run the chart shows, by name: an order, a trace id. They are listed under the chart. |
| `stateDetails` | The same for single states, by state name: how long one took. They are listed beside the state when the reader points at it. |
| `base` | An earlier version of the machine, as MachineJSON, to show a change. What the definition added is marked, and what it dropped is drawn back in as removed. |
| `walkthrough` | A guided tour: an array of `{ event, note? }`. The reader steps or plays through the events, each with its note under the chart. |
| `preset` | A look for the chart: `pine`, `ink`, `paper`, `blueprint`, `contrast`, `mono`, `dusk`, `ocean` or `rose`. |
| `direction` | Which way the chart flows: `"right"` or `"down"`. Left out, the chart picks. |

The tool's text result is the chart in words: a summary, then a line per state with where each event leads. A host that does not draw MCP app views still gets the whole chart, and so does the model. It is the same text as the element's `describe()`. See [Accessibility](accessibility.md#the-chart-in-words).

The tool takes data only: a definition that carries code (`@code`, `@expr`) is refused, so nothing a model sends is run. The server is `src/mcp/server.ts` and the view `src/mcp/views/statechart/view.tsx`.

A `base` that carries code is refused in the same way.
