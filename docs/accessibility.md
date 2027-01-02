# Accessibility

What a chart gives a reader who does not see it, does not use a mouse, or needs more contrast or less motion. The last section says what has been tested and what has not.

## The chart in words

Each chart is a `figure`. It is named by its `caption`, or "Statechart of" and the machine's id when there is no caption.

The figure has a generated text description:

- A summary sentence: the number of states and transitions, where the machine starts, and any state nothing leads to.
- One line per state, saying where each event leads.

For a two-state toggle it reads:

```text
Statechart of toggle: 2 states and 2 transitions. It starts in off.
off: TOGGLE goes to on.
on: TOGGLE goes to off.
```

`describe()` returns the same text, with where the machine is now added to the summary. Use it to put the description on the page, in a test, or in a prompt:

```js
const chart = document.querySelector("auto-visualizer")
await chart.whenReady()
console.log(chart.describe())
```

The MCP tool returns this text as its result too. See [Agents](agents.md#in-a-conversation-as-an-mcp-app).

## Announcements

Moves made by clicking an event or by `send()` are announced through a polite live region: "Now in payment." Walkthrough steps are announced from the walkthrough line under the chart, so each step's note is read as it shows.

## Keyboard

Tab reaches the chart, the arrow keys move from state to state, and Enter goes to the focused state or inspects it.

## Motion

When an event is sent, a dot travels the transition it took. Readers who ask for less motion (`prefers-reduced-motion`) don't get the dot, the view jumps to where a step leads, and menus appear in place. `autoplay` does not step the walkthrough for them: they step it themselves. In an exported animated SVG they see the last step as a still image.

## Contrast

Every preset keeps text at 4.5:1 and lines, outlines and icons at 3:1, in light and dark. To check a theme of your own, call `checkContrast()`. It measures what is painted at the moment it is called, so call it in the state you want checked: hovered, focused, stepped. See [Check a theme's contrast](theming.md#check-a-themes-contrast).

With `prefers-contrast: more` and no `preset` attribute, the chart uses the `contrast` preset.

Under `forced-colors: active`, all chart colours map to system colours (`Canvas`, `CanvasText`, `Highlight`, `GrayText`), regardless of theme or preset. The active state keeps its thick outline, so it is not told apart by colour alone. See [High contrast and forced colours](theming.md#high-contrast-and-forced-colours).

## Captions and fallback content

Set `caption` to say what the chart shows. Screen readers announce the chart by it.

Content you write inside the tag, such as an image with alt text, is what a reader without JavaScript keeps. See [Loading, errors and fallback content](embed.md#loading-errors-and-fallback-content).

## What has been tested

The behaviour on this page has been tested with Chromium's media emulation and automated checks. It has not yet been tested with a screen reader, or on Windows High Contrast itself. If you use one and something reads badly, please [open an issue](https://github.com/jagreehal/autovisualizer/issues).
