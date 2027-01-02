# autovisualizer

## 0.15.0

### Minor Changes

- bc20824: Charts show what your page knows about a run, and follow one finger on a phone.
  
  - `details` lists names and values in a table under the chart, such as a customer or a trace id with its link. `stateDetails` lists them for one state, in a box that opens when a reader points at it, tabs to it or taps it. A value can be a link, and can have a copy button. Set either again as a live run changes. The `show-statechart` tool takes both.
  - On a touch screen, one finger pans a chart sideways, and a pinch works from anywhere on it.
  - Page CSS styles the chart's parts with `auto-visualizer ::part(details)`, with a space after the tag's name.

### Patch Changes

- 8826afc: The docs, home page and MCP tool show that any workflow or process can be drawn and stepped through, as well as XState machines: from JSON anywhere, and from a Mermaid state diagram in the embed and the playground.
- bbbf78e: The playground's **Connect** button, the home page and the docs show how to add the MCP server to Claude, Claude Code, Codex, Cursor and VS Code, and how to install the agent skills with `npx skills add jagreehal/autovisualizer`.
- c56e279: Links in a chart drawn in a conversation open through the chat app, and show their address. `details` and `state-details` take `null` for nothing to say. Keyboard focus goes back to a state when a live run clears its details.
- 99db60f: A value in `details` or `stateDetails` takes `undefined` for a part the page doesn't have, such as a trace with no link yet. The docs show how to link a run to its OpenTelemetry trace.
- 319cb95: The docs are a site at https://auto-visualizer.vercel.app/docs/, with search and examples that run on the page.

## 0.14.0

### Minor Changes

- 2aaef20: One look for every state, live and exported.
  
  - The active mark is a single outline on final states too. States you colour, and those a comparison marks, keep their own outline inside it.
  - State outlines follow `--autoviz-line-width`, shaped and coloured ones too (shapes up to 2px), and a name on its own sits in the middle.
  - Exported SVGs draw what the live chart does: start arrows, descriptions, icons, warnings, rounded lines, your `colors`, and a comparison's colours.
  - The README shows a machine as code, JSON, Mermaid or a file.

## 0.13.0

### Minor Changes

- 0836fe5: Charts have a look of their own, work in more places, and say more about the machine.
  
  - **Look.** Flat outlined states, an orchid accent and ten presets, including `shadcn` for your own theme. A few `--autoviz-*` properties set the rest, and `checkContrast()` tests the result against WCAG.
  - **Reading.** Large charts open at a size you can read. Click a state to walk there, list the paths to every state, open a key, or explore by keyboard. `source` links a state to its code, and `describe()` gives the chart in words.
  - **Live machines.** `follow(actor)` keeps a chart on a running actor. `live` with `snapshot` follows one on a server.
  - **Scripting.** `whenReady()`, `send()`, `reset()`, `getState()` and `getRun()`, with `chart-ready`, `chart-change` and `chart-error` events. `import "autovisualizer"` is typed and installs no dependencies.
  - **Changes.** `base` draws two versions in one chart, in exported SVGs too, with moved and renamed states at both places.
  - **Reviews.** The pull-request action reports changed conditions, timers and actions beside the shape, and links to each change as a chart to step through. Run it anywhere with `npx autovisualizer review`.
  - **Agents.** `tools` offers a chart to the browser's agent through WebMCP, and `/mcp` serves an MCP app that draws machines in a conversation.
  - **Playground.** `/play` draws the code, MachineJSON or Mermaid you paste, and exports an embed or an SVG. A share link carries the whole session.
- 88a04e1: One bold outline marks where the machine is, the playground has a Look menu, and agents can use charts in more versions of Chrome.
  
  - **Active state:** the outline is the same on every shape and in SVG exports. States with a colour of their own keep it inside, and lines stop at the outline's edge. High contrast mode shows the active state and the events you can send more clearly.
  - **Look menu:** try the nine looks on your own machine. The one you choose goes with the embed, SVG exports and share links.
  - **Agents:** `tools` works through `window.toolManager` and `document.modelContext`. Transition descriptions tell an agent, and `describe()`, what each event is for.
- 653654e: Embeds hold their place while they load, and you can read long conditions by touch.
  
  - **Copy embed** writes a height that suits the machine, so the page stays still as the chart arrives.
  - **The key** gives long conditions in full, with the states each one leads between.
  - **Numbers and actor ids** tell similar transitions apart on the chart, in SVG exports and between versions.

## 0.12.0

### Minor Changes

- 0348d54: Lines and the start arrow meet the outline of every shape. Arrows into the active state stop at its ring, on the canvas and in exported SVGs, and the ring and selection follow each shape at an even distance. Nested states have more room for bends and arrowheads.

## 0.11.0

### Minor Changes

- 9194d21: Choose how large an embedded chart opens. Set `size="fit"` on `<auto-visualizer>` to show the whole chart, or `size="0.8"` to pick the zoom. By default, large charts open at a zoom that keeps their labels readable, and the chart pans to follow the active state.

## 0.10.0

### Minor Changes

- 4de6dbe: Draw Mermaid state diagrams. Put a `stateDiagram-v2` in `<script type="text/mermaid">` inside `<auto-visualizer>`, open a `.mmd` file in the editor, or convert one to machine code with `cli.mjs mermaid diagram.mmd -o machine.ts`. Events, initial and final states, nested and parallel states and descriptions carry over.

## 0.9.0

### Minor Changes

- 75b3a07: Draw states as flowchart shapes. Tag a state `shape:diamond`, `shape:cylinder` or any of ten Mermaid shape names, colour it with `color:#6b71a8`, or theme a whole shape with `--autoviz-shape-diamond`. Shapes size to their labels in the editor, embeds and SVG exports.

## 0.8.0

### Minor Changes

- 6f4a07e: Embed charts on pages with a strict Content Security Policy, such as sandboxed iframes and Claude artifacts. `embed.js` carries its stylesheet and Geist fonts, and the layout measures labels with the same font stack the page draws, so state names and events fit with or without Geist. A button in the top-right corner shows the chart full screen. If a layout throws, the chart shows the error.

## 0.7.0

### Minor Changes

- 452ffe4: Each event gets its own space in the layout, so busy charts stay readable. Show a change with `base`: added states and transitions in green, removed ones in red, newly unreachable states flagged. Tint states with `colors`, add a line under the chart with `caption`, and theme from page CSS with `--autoviz-*` properties. States show their `description` under their name.

## 0.6.0

### Minor Changes

- fe0b4f4: Walkthroughs can talk. `speak` reads each step's note with the browser's voice, `audio-src="audio/{step}.wav"` plays a recorded clip per step, and `element.narrate = async (step) => urlOrBlob` voices steps live from any speech model. Autoplay waits for each step's audio. `element.getSteps()` lists every step's text for recording clips ahead of time, and a `step` event fires on each step.

## 0.5.0

### Minor Changes

- d5fb2d6: The action draws statecharts for your READMEs. Link an SVG, put the chart's source in a `statechart` fence inside a collapsed `<details>` block below it, and set `render: README.md`: the action draws each image with the app's export, animates charts that have a walkthrough, and commits the SVGs that changed.
  
  The review compares a pull request with the commit it branched from, so changes on the base branch since then stay out of it.
  
  Charts take a lighter look. States carry a soft shadow and a thin border, lines draw at 1.5px, and the event you can send next fills solid blue. A click or a step updates the chart at once. When two short transitions run in opposite directions between the same states, such as `ADD_ITEM` and `EMPTY` between `idle` and `cart`, their labels sit side by side.

## 0.4.1

### Patch Changes

- 198ab2c: `element.toAnimatedSvg()` leaves room for the machine's name bar, so the bar no longer covers the first state in a top-to-bottom export.

## 0.4.0

### Minor Changes

- 6581d18: `<auto-visualizer>` adds:
  
  - `definition`: draw and step XState MachineJSON on the page with no Web Worker. Put it inline, or share one across charts with `definition="#id"`.
  - `snapshot`: resume a persisted actor snapshot where it left off.
  - A height that fits the chart when the page sets none.
  - `direction="auto"` keeps the layout that shows the chart larger.
  - Deep links to a walkthrough step work from the same page.
  - `element.toAnimatedSvg()` returns the walkthrough as an animated SVG.
  - A message naming the cause when a chart's worker can't start.
  - Tooltips pass clicks through to the buttons beside them.

## 0.3.0

### Minor Changes

- 1e994f7: `<auto-visualizer>` overlays real runs on a machine and opens in any state.
  
  - `counts` puts each transition's run count on its event and dashes transitions with a count of 0.
  - The chart highlights the path that `events` and a walkthrough take.
  - `state` opens the chart in a named state. `input` and `context` set the machine's data.
  - `events` and walkthrough steps send events that carry data.
  - `direction` lays the chart out `right` or `down`.

## 0.2.0

### Minor Changes

- 8221728: Final states tagged `error` or `failure` now draw in red, in the editor, embeds and SVG exports. Other final states stay green.

## 0.1.0

### Minor Changes

- 00a9a1c: Add `<auto-visualizer>`, a web component that puts an interactive statechart in any page. Load it from a CDN with one script tag, then give it a machine inline, by URL, or from a ```statechart Markdown fence. Walkthroughs with notes, autoplay and deep links step readers through a machine.
  
  Add a GitHub Action that comments on pull requests that change XState machines, with a merge risk, the states and transitions added or removed, and a statechart per machine.
  
  Export a chart as an SVG image or an animated SVG.
