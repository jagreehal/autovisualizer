# The playground

What [the playground](https://auto-visualizer.vercel.app/play) does. It needs no account, and nothing you paste is sent to a server.

It is one page around the same `<auto-visualizer>` element you embed, so what you see there is what your readers get. To design or edit a machine, use your own editor: the playground is for seeing one.

## Draw a machine

Press **Paste**, paste a machine over the one there and press **Draw** (⌘+Enter, or Ctrl+Enter). It takes:

- **XState code**, TypeScript or JavaScript. It finds each machine your code builds with `createMachine`, `setup().createMachine`, `setupEffect().createMachine` or `machineFromJSON`, exported or not. When there are several, pick one by its name at the top.
- **A MachineJSON definition**.
- **A Mermaid state diagram**.

**Open a file**, in the **More** menu (⋯), does the same with a file: `.ts`, `.js`, `.json` or `.mmd`. Code that can't be read says why, and the chart you had stays. What you draw is kept in this browser, so a reload opens it again.

## Read the chart

- **Step through it.** Click an event to send it, or a state to be taken there. Undo takes back the last event, and reset starts over. You fire invoked actors and timers yourself: `done: deploy` or `after 30000ms` are events like any other. When a state runs one actor twice, the label adds the id you gave it, `done: authenticate (card)`, or its number, `done: authenticate (#2)`.
- **Paths.** The paths button lists the fewest events from the start to each state, and walks the one you choose.
- **Guard branches.** Literal targets in transition functions are drawn as dashed, numbered branches, each with the condition it is taken under (`[attempts >= 2]`, `[else]`). Guarded transitions written for one event are numbered too when two of them go to the same state. A state whose function computes its target is flagged, since the chart can't show where it goes.
- **Problems flagged.** States the machine can never be in are marked, and counted at the top. That covers states that lead only to each other, and a state whose one way in is an event the states inside always handle first.
- **Outcomes at a glance.** Final states draw green. Tag a final state `error` or `failure` (`tags: ["error"]`) and it draws red.
- **Flowchart shapes.** Tag a state `shape:<name>` to draw it as a flowchart shape, using Mermaid's names: `rect`, `rounded`, `stadium`, `subroutine`, `cylinder`, `circle`, `diamond`, `hexagon`, `parallelogram` or `trapezoid`. Add `color:<hex or name>` to wash it in a colour (`tags: ["shape:diamond", "color:#6b71a8"]`), or colour every state of a shape from your CSS with `--autoviz-shape-<name>`. A state's own colour wins over its shape's. Untagged states keep the rounded box.

All of this works the same in a chart on your own page. See [Embed a statechart](embed.md), and [Accessibility](accessibility.md#keyboard) for the keyboard.

## Choose a look

The palette button lists the nine looks, and the menu stays open while you try them. The one you choose goes with **Copy embed**, both SVG exports and share links, and this browser remembers it. The button beside it switches between light and dark.

## Export

**Export** has what goes on a page:

- **Copy embed**: the HTML for the chart, with the machine as data and a height that suits it in a page of text. Events you have sent come along as its walkthrough.
- **SVG image**: the chart as it stands.
- **Animated SVG**: every step since the last reset, once you have sent an event.

## Connect an assistant

**Connect** has what an assistant needs to draw charts itself: a link that adds the MCP server to Claude, the address and commands for other clients, and the command that installs the skills. See [Agents](agents.md#connect-the-mcp-server).

## Share a session

**Copy share link**, in the **More** menu, copies a link that carries the whole session: the code, the machine on show, its input, the events sent and the look. The link's hash starts with `#s1=`. Older `#code=` links still open. Sharing does not change the address bar.

Opening a link:

- A link to code that is not what this browser last had shows the code and waits. Nothing runs until you press **Run this code**.
- A link to code this browser already has opens straight away.
- Once the code has run, the link is removed from the address, so a reload shows your latest edit.
- A link that cannot be read says so.

A link over 8,000 characters is copied with a warning that some chat and mail apps cut long links. The actual limits of those apps were not measured.

## Save the machine

The **More** menu also has:

- **Save the code**, as a `.ts` file.
- **Save as MachineJSON**, XState's own format.
- **Copy as a test**, once you have sent an event: a vitest test that sends each event to `createActor(machine)` and asserts `getSnapshot().value` after it. The chart runs no invoked actors or timers, so in the test you send those events yourself, as you did here.
