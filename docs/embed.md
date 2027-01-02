# Embed a statechart

How-to guides for the `<auto-visualizer>` element. Load the script once per page, then use the tag as often as you like:

```html
<script type="module" src="https://cdn.jsdelivr.net/npm/autovisualizer@0.14.0/public/embed/embed.js"></script>
<style>auto-visualizer { display: flow-root; height: 480px }</style>
```

The `<style>` keeps the page still while charts load: see [Sizing](#sizing-direction-and-what-readers-can-do). The version in the address keeps a published page on the release you tested. The [quick start](../README.md#quick-start) shows a first chart. Every attribute, property, event and method is listed in the [reference](reference.md).

On this page:

- [A machine as code](#a-machine-as-code)
- [A machine as data](#a-machine-as-data)
- [Mermaid diagrams](#mermaid-diagrams)
- [Workflows and other processes](#workflows-and-other-processes)
- [Markdown fences](#markdown-fences)
- [Walkthroughs](#walkthroughs)
- [Show a change](#show-a-change)
- [Follow a running machine](#follow-a-running-machine)
- [Link states to their source](#link-states-to-their-source)
- [Narrate a walkthrough](#narrate-a-walkthrough)
- [Sizing, direction and what readers can do](#sizing-direction-and-what-readers-can-do)
- [Loading, errors and fallback content](#loading-errors-and-fallback-content)
- [Driving a chart from script](#driving-a-chart-from-script)
- [Attributes](#attributes)

## A machine as code

Write the machine in a `<script type="text/typescript">` inside the tag, as the [quick start](../README.md#quick-start) does.

The inner `<script type="text/typescript">` keeps the source as raw text, so `<` and `>` in TypeScript survive, and the browser neither runs it nor shows it. Or point at a file: `<auto-visualizer src="/machines/checkout.ts">`.

The code may import `xstate`, `@xstate/effect` and `effect`. It runs in a Web Worker, away from the page. See [Security](security.md) for what that does and does not protect.

## A machine as data

Give a chart an XState MachineJSON definition (from Stately or `machineToJSON`) in `<script type="application/json">`, and it is drawn and stepped on the page with no worker. It works on a page opened from disk and in sandboxed iframes, where a chart written as code can't start its worker.

```html
<auto-visualizer>
  <script type="application/json">
    {
      "id": "toggle",
      "initial": "off",
      "states": {
        "off": { "on": { "TOGGLE": { "target": "on" } } },
        "on": { "on": { "TOGGLE": { "target": "off" } } }
      }
    }
  </script>
</auto-visualizer>
```

Several charts can share one definition, each with its own walkthrough:

```html
<script type="application/json" id="checkout">{ "id": "checkout", "initial": "cart", "states": { … } }</script>
<auto-visualizer definition="#checkout" walkthrough='[{"event":"CHECKOUT"}]'></auto-visualizer>
<auto-visualizer definition="#checkout" state="payment"></auto-visualizer>
```

A definition with `@code` or `@expr` carries code, so it runs in the worker like any other.

## Mermaid diagrams

Write a Mermaid `stateDiagram-v2` in `<script type="text/mermaid">` and it becomes a machine you can step through. The converter loads only on pages that use it:

```html
<auto-visualizer>
  <script type="text/mermaid">
    stateDiagram-v2
      [*] --> off
      off --> on : TOGGLE
      on --> off : TOGGLE
  </script>
</auto-visualizer>
```

Arrow labels become events, and an arrow without a label gets the event `source--target`. Give the arrows out of one state different labels: of two with the same label, the first is kept. `[*]` marks the initial and final states, `state X { }` nests states and `--` splits them into parallel regions. `state "Long name" as X` and `X : text` become the state's description. A state lives where it is first named, unless an enclosing block claims it with `state X`, `[*] --> X` or `X --> [*]`. Notes, `direction` and styling are skipped. `<<choice>>`, `<<fork>>` and `<<join>>` become plain states, because a diagram doesn't say what their guards are. The same conversion opens `.mmd` files in the playground, and `npx autovisualizer mermaid diagram.mmd -o machine.ts` runs it from the command line.

## Workflows and other processes

A flow needs no state machine in your code to be drawn. Make each step a state, and each way out of it an event that leads to the next. Here is a payment workflow written as plain functions:

```html
<auto-visualizer direction="right">
  <script type="application/json">
    {
      "id": "payment",
      "initial": "validate",
      "states": {
        "validate": { "on": { "ok": { "target": "charge" }, "invalid": { "target": "failed" } } },
        "charge": { "on": { "ok": { "target": "paid" }, "declined": { "target": "failed" } } },
        "paid": { "type": "final" },
        "failed": { "type": "final", "tags": ["error"] }
      }
    }
  </script>
</auto-visualizer>
```

Write it by hand, or have a tool that reads your code write it. Walkthroughs, before and after, and the pull-request review of a `.json` file work as they do for any machine. So do [links to the source](#link-states-to-their-source), once each state says where it is written. To show a run as it happens, set `state` to the step it is on, and [say which run it is](#say-which-run-it-is).

## Markdown fences

Add `<meta name="auto-visualizer-fences" content="on">` to the page's `<head>`, and every fenced block tagged `statechart` becomes a chart. That covers markdown-it, marked, Shiki and Expressive Code (Starlight) output, and pages a single-page app renders later. Fences run their code with your page's origin, so leave the tag off pages where visitors write Markdown:

````md
```statechart
import { createMachine } from "xstate"
export const door = createMachine({ id: "door", initial: "closed", states: { closed: {}, open: {} } })
```
````

Recipes for Docusaurus, VitePress, Starlight and MkDocs Material are in [Docs sites](docs-sites.md).

## Walkthroughs

A walkthrough steps through events with a note for each, and a chart with an `id` deep-links to a step (`#checkout/2`), whether the link opens the page or is followed on it:

```html
<auto-visualizer
  id="checkout"
  src="/machines/checkout.ts"
  events="ADD_ITEM"
  walkthrough='[{"event":"CHECKOUT","note":"the cart is ready, ask for an address"},{"event":"SUBMIT","note":"take payment"},{"event":"PAID","note":"done"}]'
></auto-visualizer>
```

The events `events` and a walkthrough send are drawn as a path: each transition they took is highlighted, so a walkthrough that replays a real run shows its whole route.

## Show a change

Give the earlier version as `base`, and the chart draws the later one with what changed marked:

```html
<script type="application/json" id="checkout-before">{ ... }</script>
<auto-visualizer src="/machines/checkout.json" base="#checkout-before"
  caption="RETRY now loops back into payment; refund can no longer be reached."></auto-visualizer>
```

Added states and transitions are green, and removed ones red and dashed. A state with its own `id` that moved to another parent, or was renamed, is drawn at both places. A transition whose condition changed is marked too. `toAnimatedSvg()` exports the same drawing.

## Follow a running machine

A chart can follow a real actor, in the page or on a server. For an actor in the page, one call does it: the chart shows where the actor is, moves when it moves, and events a reader clicks go to the actor.

```js
const stop = document.querySelector("auto-visualizer").follow(actor)
```

It follows until you call `stop()` or take the chart out of the page.

For a machine that runs somewhere else, give the chart its state as it changes. `live` makes the chart a view of that machine: it draws each new `snapshot` (what `actor.getPersistedSnapshot()` returns, however it reached the page) without loading or laying out again, shows the transition that led there, and hands clicked events to you.

```html
<auto-visualizer id="order" live src="/machines/order.machine.json"></auto-visualizer>
<script type="module">
  const chart = document.querySelector("#order")
  const updates = new EventSource("/orders/42/state")
  updates.onmessage = (message) => (chart.snapshot = JSON.parse(message.data))
  chart.addEventListener("send", (event) =>
    fetch("/orders/42/events", { method: "POST", body: JSON.stringify(event.detail) })
  )
</script>
```

To show stored state once, with nothing live, the `snapshot` attribute alone is enough. A snapshot says where a machine is, not how it got there, so the transition shown is each one that leads from the states it was in to those it newly entered.

### Say which run it is

A chart knows its machine, and your page knows the rest: whose order it is, which trace to open, how long the payment took. `details` says it about the run, in a table under the chart. `stateDetails` says it about single states, in a box beside each one:

```js
chart.details = {
  customer: "ada@example.com",
  trace: { text: "4bf92f35", href: "https://traces.example.com/4bf92f35", copy: true }
}
chart.stateDetails = {
  payment: { took: "340ms", attempts: 2 }
}
```

Nothing shows until you set them. A state with details carries a small mark. Its box opens when a reader points at the state, reaches it by keyboard or taps it. Choosing the state keeps the box open until they press Escape or click elsewhere. Tab goes from the state into its box.

Set either again each time something changes, and the machine stays where it is. To keep them in step with an actor:

```js
const stopFollowing = chart.follow(actor)
const show = () => {
  const { context } = actor.getSnapshot()
  chart.details = { customer: context.email, attempts: context.attempts }
}
show()
const updates = actor.subscribe(show)
// When the page is done with the run: stopFollowing() and updates.unsubscribe().
```

A machine on a server can name the trace it ran under. Read the trace id where the run starts, and keep it with the run: a later request, such as the one that streams updates, has a trace of its own. With [OpenTelemetry](https://opentelemetry.io), or a library built on it:

```js
import { trace } from "@opentelemetry/api"

// Where the order starts, inside its span:
order.traceId = trace.getActiveSpan()?.spanContext().traceId

// In each update sent to the page:
const { traceId } = order
const href = `https://traces.example.com/${traceId}`
const update = {
  snapshot: order.actor.getPersistedSnapshot(),
  details: { order: order.id, trace: traceId && { text: traceId, href, copy: true } }
}
```

The page sets both as an update arrives, in place of the `snapshot` alone in [Follow a running machine](#follow-a-running-machine):

```js
updates.onmessage = (message) => Object.assign(chart, JSON.parse(message.data))
```

- A value is any JSON. A web address becomes a link. Any other object is a table of its own. What is `undefined` is left out, so a trace with no `href` yet shows its text.
- Spell a value out as `{ text, href, copy }`, with only the parts you want. `href` makes the text a link. `copy: true` adds a button that copies the text, and `copy: "4bf92f3577b34da6a3ce929d0e0e4736"` copies something else, such as the whole of an id you show in short. The button needs a page served over HTTPS, and an iframe needs `allow="clipboard-write"`.
- For details that don't change, the attributes are enough: `details='{"order":42}'` and `state-details='{"payment":{"took":"340ms"}}'`.
- Long lists scroll: the table past 128px, or 40% of a short chart, and the box past 240px. Put what readers need first.
- Everyone who can open the page can read them, so send only what those readers may see. The chart's agent tools (`tools`), `getState()` and exported SVGs leave them out.
- Style them with `auto-visualizer ::part(details)` and `auto-visualizer ::part(state-details)`. Screen readers read a state's details with the state. Changes are not announced.

## Link states to their source

Tell a chart where its code lives, and choosing a state offers a link to the line that state is written on:

```html
<auto-visualizer
  src="/machines/checkout.machine.json"
  source="https://github.com/me/app/blob/main/{path}#L{line}"
></auto-visualizer>
```

`source` is a URL with `{path}`, `{line}` and `{column}` in it. The chart fills them in from each state's `meta.location`, which a tool that reads machines out of your code can write:

```json
{ "states": { "payment": { "meta": { "location": { "filePath": "src/checkout.ts", "line": 42, "column": 5 } } } } }
```

- A link to the web needs a `filePath` relative to your repository. An absolute path gets no link, so a folder name on somebody's computer is not put in a URL.
- For local work, an editor's link opens the file there: `vscode://file/{path}:{line}:{column}`. These can take an absolute path.
- A state without a location has no link. Neither does a state that a [change](#show-a-change) removed.

## Narrate a walkthrough

Each step's note is its script. Add `speak` and the browser reads each note aloud, and `autoplay` moves on when the sentence ends:

```html
<auto-visualizer src="/machines/checkout.ts" events="ADD_ITEM" speak voice="samantha" rate="0.9"
  walkthrough='[{"event":"CHECKOUT","note":"The cart is ready, so we ask for an address."},{"event":"SUBMIT","note":"Then we take payment."}]'
></auto-visualizer>
```

For a voice model, record a clip per step and point `audio-src` at them: `audio-src="audio/{step}.wav"`, where `{step}` is the step's number. `element.getSteps()` returns each step's `index`, `event`, `note` and `text` (the note, or the event when there's no note). Send the text to any speech model and save the clips. With the [AI SDK](https://ai-sdk.dev):

```js
import { writeFile } from "node:fs/promises"
import { openai } from "@ai-sdk/openai"
import { generateSpeech } from "ai"

// The chart's steps: JSON.stringify(document.querySelector("auto-visualizer").getSteps()) in the browser console.
for (const step of steps) {
  const { audio } = await generateSpeech({
    model: openai.speech("tts-1"),
    text: step.text,
    outputFormat: "wav"
  })
  await writeFile(`audio/${step.index}.wav`, audio.uint8Array)
}
```

To voice steps live, set `narrate` to a function that returns each step's audio as a URL or a `Blob`, for example from your own speech endpoint:

```js
const chart = document.querySelector("auto-visualizer")
chart.narrate = async (step) => {
  const response = await fetch("/api/speak", { method: "POST", body: step.text })
  return response.ok ? response.blob() : undefined
}
chart.addEventListener("step", (event) => console.log(event.detail.index, event.detail.text))
```

The chart tries `narrate` first, then the `audio-src` clip, then `speak`, and waits for each step's audio before autoplay moves on. The `step` event fires on every walkthrough step, played or stepped by hand. Browsers play sound only after the reader interacts with the page, so narration starts when they press play or next.

## Sizing, direction and what readers can do

`direction` and `size` set which way the chart flows and the zoom it opens at. Both are described in the [attribute table](#attributes).

The chart shows states and events only, so it leaves the machine's name to your page. The mouse wheel and a finger swiped up or down scroll the page. Drag with the mouse, or swipe sideways, to pan the chart, and pinch to zoom it. The last button in the chart's control bar shows it full screen; inside an iframe, give the iframe `allow="fullscreen"` to show it. Charts load as they near the viewport, so a page with ten charts loads the ones your readers reach. Without a `height` in your CSS, the element sizes itself to the chart once it has drawn, from 240px to 720px for the drawing, plus any details, caption and walkthrough bar under it, which moves what is below it. A `height` in your CSS overrides that and holds the place from the start: `auto-visualizer { display: flow-root; height: 480px }`. **Copy embed** in [the playground](playground.md#export) writes the height that suits the machine. It renders in a shadow root, so your page's styles don't reach in and its styles don't leak out.

One bar in the bottom-left corner holds the chart's controls. Undo takes back the last event and reset starts over; a `live` chart has neither, since its machine is the page's. The paths button lists the fewest events from the start to each state, or says there is no way there; choosing one starts over and walks it. It reads the drawn chart, so a guard may send the machine elsewhere: the walk shows where it really goes. A `live` chart has no paths button. The key button says what each mark on the chart means, listing only the marks that chart draws, and gives in full any condition a label cuts short. Readers explore by clicking: an event sends it, and a state walks the machine there by the shortest run of events, with the way shown on hover. Turn on inspect, and hovering a state picks out its own transitions. When an event is sent, a dot travels the transition it took; readers who ask for less motion don't get the dot.

`embed.js` carries its own stylesheet and fonts, so a page whose Content Security Policy allows that script and inline styles still gets a styled chart. [Security](security.md) lists the directives. A chart written as code runs it in its own Web Worker, which needs the page served over HTTP; a chart from a definition runs on the page.

## Loading, errors and fallback content

While the chart's code loads, the tag shows "Loading statechart…" in your page's text colour. Change the wording with the CSS custom property `--autoviz-loading`, a CSS string:

```css
auto-visualizer {
  --autoviz-loading: "Drawing the checkout flow…";
}
```

Anything you write inside the tag other than `<script>` is shown in place of that line: an image, a sentence, a link. It stays until the chart's code has loaded and takes over, and it is what a reader without JavaScript keeps.

```html
<auto-visualizer src="/machines/checkout.machine.json">
  <img src="/img/checkout.svg" alt="Checkout statechart: cart, address, payment, confirmed">
</auto-visualizer>
```

The element says where it has got to in its `data-chart` attribute: `loading`, `ready` or `error`. Use it from your CSS:

```css
auto-visualizer[data-chart="loading"] { opacity: 0.6; }
auto-visualizer[data-chart="error"] { outline: 2px solid crimson; }
```

Inside the chart, the line shown while the machine loads is `::part(loading)` and an error message is `::part(error)`. See [Parts](theming.md#parts).

An event the machine doesn't accept, or a `machine` id it doesn't create, shows an error in the chart.

The same message is on the element as `chartError`, and the `chart-error` event carries it as `{ message }`.

## Driving a chart from script

The element has events and methods, so a page can wait for a chart, read where its machine is and move it.

```js
const chart = document.querySelector("auto-visualizer")

const state = await chart.whenReady()
console.log(state.active, state.accepts)

const after = await chart.send("CHECKOUT")
if (!after.handled) console.log("No state took CHECKOUT")

chart.addEventListener("chart-change", (event) => console.log(event.detail.active))
```

### Events

| Event | Detail | Fires |
| --- | --- | --- |
| `chart-ready` | `ChartState` | Once the chart has drawn its machine, and again after a new machine loads. |
| `chart-change` | `ChartState` | Each time the machine moves: a click, a walkthrough step, `send()`, or a new snapshot on a followed chart. Rapid moves may be reported once, with the latest state. |
| `chart-error` | `{ message }` | When the chart has an error to show in place of the drawing. |
| `send` | The event clicked | In a `live` chart, when the reader clicks an event. See [Follow a running machine](#follow-a-running-machine). |
| `step` | `{ index, event, note, text }` | On each walkthrough step, played or stepped by hand. See [Narrate a walkthrough](#narrate-a-walkthrough). |

`ChartState` is:

| Field | Type | |
| --- | --- | --- |
| `machine` | `string` | The machine's id. |
| `active` | `string[]` | Ids of the states the machine is in, ancestors included. |
| `accepts` | `string[]` | Events the machine accepts now. |
| `context` | JSON | The data the machine carries. |
| `done` | `boolean` | The machine reached a final state. |

### Methods

| Method | Returns | |
| --- | --- | --- |
| `whenReady()` | `Promise<ChartState>` | Resolves once the chart has drawn. Rejects with the error the chart shows. Loads a chart that is still waiting to be scrolled to. |
| `getState()` | `ChartState` | Where the machine is. |
| `send(event)` | `Promise<ChartState & { handled: boolean }>` | Sends one event, as a click on the chart does. `event` is the type as a string, or an object with a `type`. `handled` is false when no state took it. |
| `reset()` | `Promise<ChartState>` | Puts the machine back where the chart opened. |
| `describe()` | `string` | The chart in words. The same text screen readers get. See [Accessibility](accessibility.md#the-chart-in-words). |
| `follow(actor)` | `() => void` | Shows where a running XState actor is. Returns a function that stops following. |
| `toAnimatedSvg(options)` | `Promise<string>` | The walkthrough as one animated SVG. See [READMEs and pull requests](readme-and-prs.md). |
| `getSteps()` | Array of steps | Each walkthrough step's `index`, `event`, `note` and `text`. |
| `getRun()` | Array of steps | What the reader has done: where the machine started, then each `event` it took, with the `active` states and the state `value` after it. |
| `checkContrast(only)` | Array of marks | What falls short of WCAG contrast as the chart is painted now. See [Theming](theming.md#check-a-themes-contrast). |

`follow`, `send`, `reset` and `toAnimatedSvg` can be called straight away, before the chart has loaded: they wait for it. `send`, `reset` and `toAnimatedSvg` also load a chart that is waiting to be scrolled to. `follow` does not: it starts when the reader reaches the chart.

`getState`, `describe`, `getSteps`, `getRun` and `checkContrast` are synchronous. Called before the chart has drawn, they throw an error telling you to `await chart.whenReady()` first.

The `chartError` property holds the error message the chart shows, while it shows one.

### TypeScript

The npm package has `types` and `exports`. Everything the element needs is bundled: `npm install autovisualizer` installs no dependencies.

```ts
import "autovisualizer"

const chart = document.querySelector("auto-visualizer")
// chart is typed: whenReady(), send(), the chart-ready event and the rest
```

The import registers the element and types `document.querySelector("auto-visualizer")`. For JSX typing in React, add a reference to the React typings:

```ts
/// <reference types="autovisualizer/react" />
```

That adds `auto-visualizer` to React's JSX elements, with the element's props. With only the script tag and no package installed, `embed.d.ts` and `embed.react.d.ts` next to `embed.js` type the element for TypeScript and JSX.

`autovisualizer/custom-elements.json` is a Custom Elements Manifest. It lists the attributes, events, methods, CSS custom properties and parts, for editors and documentation tools.

### From React

From React, set `walkthrough`, `counts`, `input` and `context` as JSON strings with `setAttribute` (or as attributes in markup). React renders before `embed.js` defines the element, so an object passed as a prop arrives as the text `[object Object]`.

## Attributes

| Attribute | |
| --- | --- |
| `src` | URL of a machine module (`.ts`/`.js`) or a MachineJSON file (`.json`). |
| `code` | The machine's source as a string. Takes precedence over the inner script, `definition` and `src`. |
| `definition` | The machine as MachineJSON, drawn with no worker. The JSON itself, or `#id` of an element holding it (usually a `<script type="application/json">`). A `<script type="application/json">` inside the tag sets it too. Takes precedence over `src`. |
| `machine` | Id of the machine to show when the code creates several. Defaults to the first. A second machine with the same id is `machine (2)`. |
| `theme` | `auto` (default: follows the reader's system setting), `light` or `dark`. |
| `preset` | A whole look by name, in both schemes: `ink` (neutral greys, ember accent), `paper` (warm, teal, tighter corners), `blueprint` (navy, square, amber), `contrast` (black and white, heavier lines), `mono` (no hue), `dusk` (violet neutrals, rose), `ocean` (sea blues, violet) or `rose` (rose neutrals, indigo). `shadcn` takes your page's own shadcn/ui theme. Leave it out for the default, pine. Any `--autoviz-*` property the page sets still wins over the preset. See [Presets](theming.md#presets). |
| `state` | The state to open in, by path (`payment.processing`) or full id (`checkout.payment.processing`). For a parallel state, name one state per region, space-separated: `state="upload.done review.pending"`. The chart starts the machine as if its initial states led there: it skips the usual initial route, then enters the named state with its entry actions, eventless (`always`) transitions and done events, so a state that passes straight through opens where it lands. An unknown state shows an error that lists the machine's states. |
| `input` | The machine's input, as JSON: `input='{"items":2}'`. |
| `context` | Context to start with, as JSON, laid over the machine's own: `context='{"retries":2}'` changes `retries` and keeps the rest. Guards see it, and entry actions can still change it. Works with or without `state`. |
| `snapshot` | Resume exactly where an actor left off: the JSON from `actor.getPersistedSnapshot()`. Its state, context, history and pending timers come back as they were, and no entry actions run again, which `state` and `context` can't promise. Wins over both. A snapshot that doesn't fit the machine (another machine's id or version, or a state it doesn't have) shows why. |
| `live` | Follow a machine running somewhere else: set `snapshot` each time it moves and the chart moves with it; a clicked event fires `send` for the page to pass on. See [Follow a running machine](#follow-a-running-machine). |
| `tools` | Offer the chart to the browser's agent (WebMCP): one tool reads where the machine is and its transitions, another sends it an event. Named by the element's `id`, or else the machine's. Does nothing in a browser without WebMCP. See [Agents](agents.md#for-the-browsers-agent-with-webmcp). |
| `events` | Events to send before the chart shows, space-separated: `events="ADD_ITEM CHECKOUT"` opens at `address`. For events that carry data, write a JSON array of names and whole events: `events='["ADD_ITEM",{"type":"xstate.done.actor.pay","output":{"id":"tx_1"}}]'`. |
| `walkthrough` | Steps to walk through, as JSON: `[{"event":"SUBMIT","note":"take payment"}]`. Adds previous, play and next under the chart, with each step's note. An event that carries data is written whole: `{"event":{"type":"xstate.done.actor.pay","output":{"id":"tx_1"}}}`. |
| `autoplay` | Steps through the walkthrough on its own. Readers who ask for less motion step themselves. With narration, each step waits for its audio to end. |
| `speak` | Reads each step's note aloud with the browser's voice. |
| `voice` | Part of the browser voice's name for `speak`, matched case-insensitively: `voice="samantha"`. |
| `rate` | Speaking rate for `speak`, `0.1` to `10`. |
| `audio-src` | A recorded clip per step: `audio-src="audio/{step}.wav"`. A clip that can't play falls back to `speak`. |
| `counts` | How often each transition was taken, as JSON keyed by state then event: `{"payment":{"PAID":120,"DECLINED":0}}`. Each count shows on its event, and a transition taken 0 times is drawn dashed: a path the code allows that nothing took. Name a state by its key or its full id (`checkout.payment`). |
| `direction` | `auto` (default), `right` or `down`. `auto` lays the chart out both ways and keeps the one that shows it larger in its space: a long chain goes top to bottom in a wide column, a wide machine left to right in a short box, and a small machine that fits either way goes right. |
| `size` | The zoom the chart opens at. `fit` shows the whole chart. `0.8` or `80%` sets the zoom, from `0.1` to `2.5`. By default a chart opens whole, or at 60% from where it starts when its labels would be too small to read whole. Readers pan to the rest, and the chart pans to the state each event enters. With `base` it opens whole, so every change shows. Full screen shows the whole chart. |
| `base` | The machine before a change, as MachineJSON or `#id` of an element holding it. The chart shows the change: added states and transitions in green, removed ones dashed and red, and a state the change left unreachable flagged. |
| `colors` | A colour per state, as JSON keyed by state key or full id: `colors='{"payment":"purple","refund":"#e8a33d"}'`. Any CSS colour; the state gets a wash of it in light and dark themes alike. |
| `source` | Where a state's code is, as a URL with `{path}`, `{line}` and `{column}` in it. See [Link states to their source](#link-states-to-their-source). |
| `details` | What the chart can't know about the run it shows, as JSON by name: `details='{"order":42}'`. Listed in a table under the chart. See [Say which run it is](#say-which-run-it-is). |
| `state-details` | The same for single states, as JSON keyed by state key or full id: `state-details='{"payment":{"took":"340ms"}}'`. Listed in a box beside the state. |
| `caption` | A line under the chart saying what it shows. Screen readers announce the chart by it. |
| `labels` | The chart's own words in another language, as JSON by name: `labels='{"next":"Étape suivante","moved":"Maintenant dans {states}."}'`. The names are `loading`, `chart` (`{machine}`), `live`, `details`, `walkthrough`, `previous`, `next`, `play`, `pause`, `start`, `moved` and `stayed` (both `{states}`). The key, the zoom controls and the generated description are English only for now. |

A state's `description` (XState's own field) is drawn under its name, wrapped to fit.
