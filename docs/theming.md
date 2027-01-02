# Theming

How to give a chart your site's look: colours, presets, contrast and the parts you can style.

On this page:

- [Theme it](#theme-it)
- [On a shadcn/ui site](#on-a-shadcnui-site)
- [Presets](#presets)
- [Check a theme's contrast](#check-a-themes-contrast)
- [High contrast and forced colours](#high-contrast-and-forced-colours)
- [Parts](#parts)

## Theme it

The chart has its own look, and every colour in it is a CSS custom property you set from your page. Five colours set the whole chart; the grid, containers and event labels follow from them:

| Property | |
| --- | --- |
| `--autoviz-canvas` | The background. |
| `--autoviz-node`, `--autoviz-node-border` | A state's fill and outline. |
| `--autoviz-edge` | Transition lines and the outline of event labels. |
| `--autoviz-active` | Where the machine is: the active state's outline and the events you can send. |
| `--autoviz-radius`, `--autoviz-event-radius` | Corner radius of states (up to `14px`) and of event labels, in px. |
| `--autoviz-group-radius`, `--autoviz-chrome-radius` | Corner radius of groups of states, and of the controls around the chart. |
| `--autoviz-line-width` | The weight of outlines and transition lines (`1.5px`). |
| `--autoviz-dim-opacity` | How far back the parts the machine isn't in stand (`0.8`). |
| `--autoviz-shadow` | The shadow under the controls: any `box-shadow`, or `none`. |
| `--autoviz-font`, `--autoviz-font-mono` | The font families. Labels are measured in the font you name, so states and events still fit their text. Load the font on your page. |

Text stays readable on a background you change: it turns near-black on a light one and near-white on a dark one. To choose it yourself, set `--autoviz-canvas-fg`, `--autoviz-node-fg`, `--autoviz-pill-fg` or `--autoviz-active-fg`. Lines are yours to check: an accent or edge colour close to the canvas will be hard to see.

Write both schemes in one value with `light-dark()`. The chart resolves it by its `theme` attribute, so a chart set to `theme="dark"` stays dark on a light system:

```css
auto-visualizer {
  --autoviz-canvas: light-dark(#fffaf0, #1a1410);
  --autoviz-active: light-dark(#0f766e, #5eead4);
  --autoviz-radius: 4px;
}
```

Each remaining token can be set the same way: `--autoviz-grid`, `--autoviz-casing`, `--autoviz-parent`, `--autoviz-parent-border`, `--autoviz-parent-header`, `--autoviz-header`, `--autoviz-pill`, `--autoviz-pill-fg`, `--autoviz-active-fill`, the final states' `--autoviz-final-fill`, `-border` and `-fg` (and `--autoviz-error-final-*`), `--autoviz-warn`, `--autoviz-warn-fill`, `-border` and `-fg`, `--autoviz-inferred`, `--autoviz-added` and `--autoviz-removed`. `src/canvas/palette.ts` lists the defaults.

The toolbars, tooltips and walkthrough bar use [shadcn/ui](https://ui.shadcn.com/docs/theming)'s token names with the same prefix: `--autoviz-background`, `--autoviz-foreground`, `--autoviz-border`, `--autoviz-muted-foreground`, `--autoviz-accent`, `--autoviz-popover` and the rest. The properties inherit, so set them on `:root` to theme every chart on the site, or on one element to theme one chart. `toAnimatedSvg()` draws the chart with the theme the page gave it, in the scheme it shows.

## On a shadcn/ui site

Hand the chart your site's own theme:

```html
<auto-visualizer preset="shadcn" src="/machines/checkout.machine.json"></auto-visualizer>
```

It takes `--background`, `--foreground`, `--card`, `--card-foreground`, `--muted-foreground`, `--primary`, `--radius` and `--font-sans` from the page, and changes when they do. With `theme` left on `auto` it follows the `.dark` class on your page, not the reader's system setting.

shadcn's tokens are made for cards and buttons, and many accents are too pale to draw lines with. So transition lines, outlines and the accent are taken darker on a light page, or lighter on a dark one, where they need it. Your accent can look a shade stronger on the chart than on your buttons. Any `--autoviz-*` property you set still wins.

The tokens have to be whole colours, as Tailwind v4 themes write them. If yours are bare HSL channels (`--background: 0 0% 100%`), set the `--autoviz-*` properties yourself and wrap each one: `--autoviz-canvas: hsl(var(--background))`.

## Presets

Start from a preset when you want a whole look by name, in both colour schemes:

```html
<auto-visualizer preset="paper" src="/machines/checkout.machine.json"></auto-visualizer>
```

| Preset | |
| --- | --- |
| *(none)* or `pine` | The default: a pale pine canvas, white outlined states, an orchid accent. |
| `ink` | Neutral greys with an ember accent. Sits in any site without bringing a hue of its own. |
| `paper` | Warm paper and teal, with tighter corners. For long-form docs. |
| `blueprint` | A drafting sheet: navy lines, square corners, an amber accent. |
| `contrast` | Black and white with heavier lines, for projectors, print and readers who need more contrast. |
| `mono` | No hue at all: black, white and greys. |
| `dusk` | Violet-tinted neutrals with a rose accent. |
| `ocean` | Cool sea blues with a violet accent. |
| `rose` | Soft rose neutrals with an indigo accent. |
| `shadcn` | Your page's own theme. See [On a shadcn/ui site](#on-a-shadcnui-site). |

A preset is a starting point. Any property above still wins over it, so `preset="ink"` with `--autoviz-active: #7c3aed` is ink with your accent. Exports take the preset too.

## Check a theme's contrast

Every preset keeps text at 4.5:1 and lines, outlines and icons at 3:1, in light and dark, dimmed states included. A theme of your own is judged the same way: ask a chart what falls short of WCAG as it is drawn right now.

```js
const weak = document.querySelector("auto-visualizer").checkContrast()
// [{ kind: "line", label: "Edge from cart to payment", foreground: "#d9dedc", background: "#f3f7f5", ratio: 1.3, required: 3 }]
```

An empty list means nothing falls short. `checkContrast("all")` returns every mark it measured. It reads the colours the browser painted, so run it in the states you care about (mid-walkthrough, in the other scheme) and in a test if you want it held.

`checkContrast()` measures what is painted at the moment it is called. Call it in the state you want checked: hovered, focused, stepped. It is synchronous, so wait for the chart first with `await chart.whenReady()`.

## High contrast and forced colours

A reader who asks their system for more contrast (`prefers-contrast: more`) gets the `contrast` preset, unless the chart has a `preset` attribute. A preset you set wins.

Under `forced-colors: active`, every chart colour maps to a system colour: `Canvas`, `CanvasText`, `Highlight` and `GrayText`. This holds whatever the theme or preset, and your `--autoviz-*` colours are not used there. The active state keeps its thick outline, so it is not told apart by colour alone.

This has been tested with Chromium's media emulation. It has not yet been tested on Windows High Contrast itself. See [Accessibility](accessibility.md#what-has-been-tested).

## Parts

The chart renders in a shadow root, so page CSS does not reach its insides. Seven parts are open to `::part()`, with a space after the tag's name: the shadow root belongs to an element inside it.

| Part | |
| --- | --- |
| `::part(controls)` | The buttons over the chart: undo, reset, paths, the key, zoom and layout. |
| `::part(walkthrough)` | The bar under the chart that steps a walkthrough. |
| `::part(details)` | The names and values under the chart, from `details`. |
| `::part(state-details)` | The box beside a state, from `stateDetails`. |
| `::part(caption)` | The caption under the chart. |
| `::part(loading)` | The line shown while the machine loads. |
| `::part(error)` | The message shown in place of a chart that couldn't be drawn. |

```css
auto-visualizer ::part(caption) {
  font-style: italic;
}
auto-visualizer ::part(controls) {
  display: none;
}
```

The line the tag shows before the chart's code has loaded is not a part: set its wording with `--autoviz-loading`. See [Loading, errors and fallback content](embed.md#loading-errors-and-fallback-content).
