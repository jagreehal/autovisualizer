---
"autovisualizer": minor
---

Charts have a look of their own, work in more places, and say more about the machine.

- **Look.** Flat outlined states, an orchid accent and ten presets, including `shadcn` for your own theme. A few `--autoviz-*` properties set the rest, and `checkContrast()` tests the result against WCAG.
- **Reading.** Large charts open at a size you can read. Click a state to walk there, list the paths to every state, open a key, or explore by keyboard. `source` links a state to its code, and `describe()` gives the chart in words.
- **Live machines.** `follow(actor)` keeps a chart on a running actor. `live` with `snapshot` follows one on a server.
- **Scripting.** `whenReady()`, `send()`, `reset()`, `getState()` and `getRun()`, with `chart-ready`, `chart-change` and `chart-error` events. `import "autovisualizer"` is typed and installs no dependencies.
- **Changes.** `base` draws two versions in one chart, in exported SVGs too, with moved and renamed states at both places.
- **Reviews.** The pull-request action reports changed conditions, timers and actions beside the shape, and links to each change as a chart to step through. Run it anywhere with `npx autovisualizer review`.
- **Agents.** `tools` offers a chart to the browser's agent through WebMCP, and `/mcp` serves an MCP app that draws machines in a conversation.
- **Playground.** `/play` draws the code, MachineJSON or Mermaid you paste, and exports an embed or an SVG. A share link carries the whole session.
