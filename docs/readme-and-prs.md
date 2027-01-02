# In READMEs, issues and pull requests

How to show a statechart where scripts don't run: as an SVG image the action draws, or one you export yourself.

## Let the action draw the images

GitHub can't run the element, so give it an image. Put each chart in your Markdown as an SVG link with its source in a collapsed `<details>` block below it:

````md
![Door statechart](docs/door.svg)
<details><summary>Statechart source</summary>

```statechart walkthrough='[{"event":"OPEN","note":"someone knocks"}]'
import { createMachine } from "xstate"
export const door = createMachine({ id: "door", initial: "closed", states: { closed: { on: { OPEN: { target: "open" } } }, open: {} } })
```
</details>
````

Then let the action draw the images. With `render`, it finds each chart, draws it with the same export as the app, and commits the SVGs that changed. A chart with a `walkthrough` becomes an animated SVG. Attributes on the fence line are the element's own (`walkthrough`, `events`, `state`, `direction`), and source that starts with `{` is MachineJSON:

```yaml
on:
  pull_request:
    paths: ['**/*.md']
permissions:
  contents: write
jobs:
  statecharts:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v7
        with: { ref: '${{ github.head_ref }}' }
      - uses: actions/setup-node@v7
        with: { node-version: 24 }
      - uses: jagreehal/autovisualizer@v0.15.0
        with:
          render: README.md docs/guide.md
```

It draws in the runner's Chrome. To draw them on your own machine, run `npx autovisualizer render README.md` with `@playwright/test` installed beside the package: see [the command line](action.md#render).

## Export by hand

You can also export by hand. In [the playground](https://auto-visualizer.vercel.app/play), **Export → SVG image** exports the chart as one self-contained SVG, and **Export → Animated SVG** exports every step since the last reset, like the demo at the top of the [README](../README.md). Both follow the reader's light or dark setting, and readers who ask for less motion see the last step as a still image.

## Export from your docs build

From your own docs build, ask a chart on your page for its walkthrough as an animated SVG: `await element.toAnimatedSvg({ title, stepMs, direction })` (`direction` is `right`, the default, or `down`). It returns the SVG text, a frame per step, captioned with the step's event and note, so keep notes short. Call it from a headless browser. It waits for the chart to draw:

```js
const chart = page.locator("auto-visualizer#checkout")
const svg = await chart.evaluate((element) => element.toAnimatedSvg({ title: "Checkout" }))
```
