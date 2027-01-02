---
name: embed-statechart
description: Embed a diagram readers can step through, of a state machine, a workflow or any process with steps, in a docs site, blog or any HTML page with the <auto-visualizer> web component. Use when someone wants a diagram readers can click through, a guided walkthrough of a flow, or a ```statechart fence in Markdown to render as a chart.
---

# Embed a statechart

`<auto-visualizer>` draws a flow and lets readers send events to it. It reads XState v6 and `@xstate/effect` code. For a flow with no state machine, write each step as a state and each outcome as an event, in JSON or a Mermaid `stateDiagram-v2`. It needs one script tag. It loads from the `autovisualizer` npm package on any CDN; pin a version, as here, to keep your docs on the release you tested.

```html
<script type="module" src="https://cdn.jsdelivr.net/npm/autovisualizer@0.14.0/public/embed/embed.js"></script>
```

## Give it a machine

Pick one source:

1. **Inline.** Put the code in a `<script type="text/typescript">` inside the tag. The browser keeps it as raw text, so TypeScript generics survive.

   ```html
   <auto-visualizer>
     <script type="text/typescript">
       import { createMachine } from "xstate"
       export const toggle = createMachine({
         id: "toggle",
         initial: "off",
         states: { off: { on: { TOGGLE: { target: "on" } } }, on: { on: { TOGGLE: { target: "off" } } } }
       })
     </script>
   </auto-visualizer>
   ```

2. **A file.** `<auto-visualizer src="/machines/checkout.ts">`. A `.json` URL loads XState MachineJSON.
3. **A definition.** Put XState MachineJSON in a `<script type="application/json">` inside the tag. The chart draws and steps it on the page with no Web Worker, so it works on a page opened from disk and in sandboxed iframes. Several charts can share one: give the script an `id` and write `definition="#checkout"` on each chart. A definition with `@code` or `@expr` runs that code in the worker.
4. **A Mermaid diagram.** Put a `stateDiagram-v2` in a `<script type="text/mermaid">` inside the tag. Arrow labels become events, `[*]` marks initial and final states, `state X { }` nests and `--` splits parallel regions. To keep the result as code, run `npx autovisualizer mermaid diagram.mmd -o machine.ts`.
5. **Markdown.** Add `<meta name="auto-visualizer-fences" content="on">` to the page's `<head>`, and a fenced block tagged `statechart` becomes a chart. This covers markdown-it, marked, Shiki and Expressive Code (Starlight), including pages a single-page app renders later. Fences run their code with the page's origin: leave the tag off pages where visitors write Markdown, such as comments or wikis.

The code may import `xstate`, `@xstate/effect` and `effect`. When it creates several machines, pick one with `machine="id"`.

## Tell a story

- `events="ADD_ITEM CHECKOUT"` sends events before the chart shows, so it opens partway through. Events that carry data go in a JSON array: `events='["ADD_ITEM",{"type":"xstate.done.actor.pay","output":{"id":"tx_1"}}]'`.
- `state="payment.processing"` opens the chart in that state, by path or full id. For a parallel state, name one state per region, space-separated. Reach for it when events alone would take a long story to get there. The chart enters the state as if the machine's initial states led there, with its entry actions, eventless transitions and done events, so a state that passes straight through opens where it lands.
- `input='{"items":2}'` sets the machine's input. `context='{"retries":2}'` lays fields over the machine's context before it starts, so guards see them. It works with or without `state`.
- `snapshot='{…}'` resumes an actor where it left off. Pass the JSON from `actor.getPersistedSnapshot()`. State, context, history and pending timers come back as they were, and entry actions don't run again. It wins over `state` and `context`.
- `walkthrough='[{"event":"SUBMIT","note":"take payment"}]'` adds previous, play and next controls with a note per step. An event with data is written whole: `{"event":{"type":"xstate.done.actor.pay","output":{"id":"tx_1"}},"note":"paid"}`.
- `autoplay` steps through the walkthrough by itself. Readers who prefer reduced motion step by hand.
- Narrate it: `speak` reads each note with the browser's voice (`voice`, `rate`). `audio-src="audio/{step}.wav"` plays a recorded clip per step; record them from `element.getSteps()` with any speech model. `element.narrate = async (step) => urlOrBlob` voices steps live. Autoplay waits for each step's audio, and the `step` event fires on every step.
- Give the element an `id` and each step lands in the URL (`#checkout/2`). Share that link to open the walkthrough at that step, or link to it from the same page.

## Drive it from the page

- `await chart.whenReady()` resolves with where the machine is, or rejects with the error the chart shows. `send(event)`, `reset()` and `toAnimatedSvg()` wait for the chart by themselves. `getState()`, `getRun()` and `describe()` need it drawn first.
- The element fires `chart-ready`, `chart-change` and `chart-error`, and keeps `data-chart` at `loading`, `ready` or `error`.
- `chart.follow(actor)` keeps the chart on a running XState actor, both ways. For a machine on a server, add `live`, set `chart.snapshot` each time it moves, and pass on the `send` events.
- `chart.details = { customer: "ada@example.com", trace: { text: "4bf92f35", href: "https://…" } }` lists what the page knows about the run in a table under the chart. `chart.stateDetails = { payment: { took: "340ms" } }` lists the same for one state, in a box beside it. Add `copy: true` to a `{ text, href }` value for a copy button. Set them again as things change. Show only what the page's readers may see.
- `tools` offers the chart to the browser's agent through WebMCP: one tool reads it, the other sends it an event.
- `import "autovisualizer"` from npm registers the element and types it. See `docs/embed.md`.

## Fit it to the page

- The chart has no title bar or breadcrumb. Name the machine in the page's prose or heading.
- Readers scroll past a chart with the wheel or a finger swiped up or down. A mouse drag or a sideways swipe pans it, and a pinch zooms it.
- The last button in the chart's control bar shows it full screen. In an iframe, add `allow="fullscreen"` to the iframe to show the button.
- `embed.js` carries its stylesheet and fonts. A page with a strict Content Security Policy needs `script-src` for the embed's origin and `style-src 'unsafe-inline'`. Add `font-src data:` for the chart's own fonts; without it the chart uses the fallback font. See `docs/security.md`.
- `direction` is `auto`, `right` or `down`. `auto` lays the chart out both ways and keeps the one that shows it larger.
- `size="fit"` shows the whole chart: pick it for an overview. `size="0.8"` or `size="80%"` sets the zoom the chart opens at: pick it for readable labels. Leave `size` unset and a chart opens whole, or at 60% from where it starts when its labels would be too small to read whole. With `base` it opens whole. Readers pan to the rest, and the chart pans to the state each event enters.
- `base` is the machine before a change (MachineJSON or `#id`): the chart marks added transitions and states green, removed ones red and dashed. A state that moved or was renamed shows at both places.
- `colors` gives states a CSS colour by key or id: `colors='{"payment":"purple"}'`. `caption` adds a line under the chart. A state's `description` shows under its name.
- `source="https://github.com/me/app/blob/main/{path}#L{line}"` links a chosen state to its code, read from the state's `meta.location` (`{"filePath":"src/checkout.ts","line":12}`, relative to the repository).
- Theme from page CSS with `--autoviz-*` properties. `preset="ink"` (or `paper`, `blueprint`, `contrast`, `mono`, `dusk`, `ocean`, `rose`) is a whole look by name; properties still win over it. Five set the look: `--autoviz-canvas`, `--autoviz-node`, `--autoviz-node-border`, `--autoviz-edge` and `--autoviz-active`; the grid, containers and event labels follow from them, and text turns dark or light to stay readable. Give both schemes in one value with `light-dark()`: `auto-visualizer { --autoviz-active: light-dark(#0f766e, #5eead4) }`. `--autoviz-radius` and `--autoviz-event-radius` set the corners of states and events, in px. `--autoviz-font` and `--autoviz-font-mono` set the fonts. The toolbars take shadcn/ui token names with the prefix (`--autoviz-background`, `--autoviz-foreground`, `--autoviz-border`). On a shadcn/ui site use `preset="shadcn"`: it takes the page's own theme and follows its `.dark` class. Exported SVGs carry the theme.
- Set a height so the page stays still while the chart loads: `auto-visualizer { display: flow-root; height: 480px }`. Without one, the element sizes itself once it has drawn, from 240px to 720px plus the details, caption and walkthrough bar under it, and moves what is below it.
- `theme` is `auto` (the reader's system setting), `light` or `dark`.
- Final states draw green. Tag a final state `error` or `failure` to draw it red.
- Tag a state `shape:<name>` to draw a flowchart shape: `rect`, `rounded`, `stadium`, `subroutine`, `cylinder`, `circle`, `diamond`, `hexagon`, `parallelogram` or `trapezoid`. Add `color:<hex or name>` to colour one state, or set `--autoviz-shape-diamond` (any shape name) in page CSS to colour every state of that shape.
- Charts load as they near the viewport. A page with ten charts loads the ones readers scroll to.
- Styles stay inside a shadow root, so the page and the chart keep their own CSS.
- `embed.d.ts` and `embed.react.d.ts` sit next to `embed.js` and type the element for TypeScript and JSX.

## Check your work

Open the page and confirm the chart draws. With a theme of your own, `chart.checkContrast()` should return an empty list. An event the machine doesn't accept, or a `machine` id the code doesn't create, shows its message inside the chart. Fix the attribute it names.

For a README or pull request, where scripts can't run, link an SVG image and put the chart's source in a `statechart` fence inside a collapsed `<details>` block below it. The Autovisualizer action with `render: README.md` draws the image and commits it; see `docs/readme-and-prs.md`. To export by hand, use **Save → SVG image** or **Save → Animated SVG** in the playground. A docs build can call `await element.toAnimatedSvg({ title })` on a loaded chart from a headless browser to get its walkthrough as an animated SVG.
