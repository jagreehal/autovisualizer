# Docs sites: Docusaurus, VitePress, Starlight, MkDocs Material

Manual recipes for putting `<auto-visualizer>` in a docs site. There is no plugin for any of these: each recipe is a script tag, a chart in a page, and a few lines that follow the site's light and dark toggle.

**These recipes have not been tested against each framework's current release.** They are starting points, worked out from how the element behaves and from each framework's configuration options as we know them. The theme-toggle selectors in particular are guesses to verify: open your site, switch the theme, and check which attribute or class changes on `<html>` (or `<body>`). If a recipe is wrong for your version, please [open an issue](https://github.com/jagreehal/autovisualizer/issues).

## The three pieces

### 1. The script tag

Every recipe loads the same module script, pinned to a version:

```html
<script type="module" src="https://cdn.jsdelivr.net/npm/autovisualizer@0.14.0/public/embed/embed.js"></script>
```

Add this to the site's CSS, so pages stay still while charts load:

```css
auto-visualizer { display: flow-root; height: 480px }
```

This covers charts written as the element. A Markdown fence takes the height of its code block until the script replaces it.

### 2. A chart in a page

Where a page passes HTML through untouched, write the element with its machine inside it:

```html
<auto-visualizer>
  <script type="application/json">
    { "id": "toggle", "initial": "off", "states": { "off": { "on": { "TOGGLE": { "target": "on" } } }, "on": { "on": { "TOGGLE": { "target": "off" } } } } }
  </script>
</auto-visualizer>
```

Use `<script type="text/typescript">` in the same place for a machine written as code. See [Embed a statechart](embed.md).

Some page formats change what is inside the tag. MDX reads `{` as the start of an expression, and Vue templates drop `<script>` tags. There, keep the machine out of the page: put it in a file and name it with `src`.

```html
<auto-visualizer src="/machines/toggle.json"></auto-visualizer>
```

A chart loaded with `src` uses the Web Worker, so the site must be served over HTTP. To avoid the worker, write the machine as a string in the `definition` attribute: `definition='{"id":"toggle", …}'`.

Where the site lets you add tags to `<head>`, you can turn on fences instead. Add `<meta name="auto-visualizer-fences" content="on">` and a fenced block tagged `statechart` becomes a chart. The element looks for `pre > code.language-statechart`, `pre.language-statechart` and `pre[data-language='statechart']`. A highlighter that writes different markup is not matched. See [Markdown fences](embed.md#markdown-fences) before turning this on where visitors write Markdown.

### 3. Follow the site's theme

By default a chart follows the reader's system setting. A site with its own toggle sets each chart's `theme` attribute to match. This helper watches one element and keeps every chart in step, including charts added later:

```js
function followSiteTheme(target, isDark) {
  const apply = () => {
    const theme = isDark(target) ? "dark" : "light"
    for (const chart of document.querySelectorAll("auto-visualizer")) chart.setAttribute("theme", theme)
  }
  new MutationObserver(apply).observe(target, { attributes: true })
  new MutationObserver(apply).observe(document.body, { childList: true, subtree: true })
  apply()
}
```

Each recipe below calls it with that site's element and test. Load it after the page's `<body>` exists, for example from a module script.

## Docusaurus

**Script tag.** Add it to `scripts` in `docusaurus.config.js`:

```js
export default {
  scripts: [
    { src: "https://cdn.jsdelivr.net/npm/autovisualizer@0.14.0/public/embed/embed.js", type: "module" }
  ]
}
```

**A chart in a page.** Docusaurus pages are MDX, so braces inside the tag are read as expressions. Put the machine in `static/machines/` and use `src`:

```mdx
<auto-visualizer src="/machines/toggle.json"></auto-visualizer>
```

Attributes that take JSON are written as strings: `walkthrough='[{"event":"TOGGLE"}]'`. See [From React](embed.md#from-react).

**Theme.** Docusaurus is expected to set `data-theme` on `<html>`. Put the helper and this call in a file listed in `clientModules`:

```js
followSiteTheme(document.documentElement, (root) => root.dataset.theme === "dark")
```

## VitePress

**Script tag.** Add it to `head` in `.vitepress/config.js`, and tell Vue the tag is a custom element:

```js
export default {
  head: [
    ["script", { type: "module", src: "https://cdn.jsdelivr.net/npm/autovisualizer@0.14.0/public/embed/embed.js" }]
  ],
  vue: {
    template: { compilerOptions: { isCustomElement: (tag) => tag === "auto-visualizer" } }
  }
}
```

**A chart in a page.** VitePress compiles Markdown as a Vue template, which drops a `<script>` inside the tag. Put the machine in `public/machines/` and use `src`:

```md
<auto-visualizer src="/machines/toggle.json"></auto-visualizer>
```

Fences are unverified here: check that VitePress's code block markup matches one of the three selectors above before relying on the meta tag.

**Theme.** VitePress is expected to put a `dark` class on `<html>`. Call the helper from `.vitepress/theme/index.js`, in the browser only:

```js
if (typeof document !== "undefined") {
  followSiteTheme(document.documentElement, (root) => root.classList.contains("dark"))
}
```

## Astro Starlight

**Script tag.** Add it to `head` in the Starlight options in `astro.config.mjs`. The fence meta tag goes in the same place:

```js
starlight({
  title: "My docs",
  head: [
    {
      tag: "script",
      attrs: { type: "module", src: "https://cdn.jsdelivr.net/npm/autovisualizer@0.14.0/public/embed/embed.js" }
    },
    { tag: "meta", attrs: { name: "auto-visualizer-fences", content: "on" } }
  ]
})
```

**A chart in a page.** With the meta tag, write a fence in any page. Starlight highlights code with Expressive Code, whose output the element reads:

````md
```statechart
import { createMachine } from "xstate"
export const door = createMachine({ id: "door", initial: "closed", states: { closed: {}, open: {} } })
```
````

In a `.md` page you can also write the element with an inner `<script type="application/json">`. In an `.mdx` page use `src`, with the machine in `public/machines/`.

**Theme.** Starlight is expected to set `data-theme` on `<html>`. Add the helper and this call in another `head` entry, a `script` with `type: "module"` and the code as its `content`:

```js
followSiteTheme(document.documentElement, (root) => root.dataset.theme === "dark")
```

## MkDocs Material

**Script tag.** Add it to `extra_javascript` in `mkdocs.yml`, as a module:

```yaml
extra_javascript:
  - path: https://cdn.jsdelivr.net/npm/autovisualizer@0.14.0/public/embed/embed.js
    type: module
  - javascripts/statechart-theme.js
```

**A chart in a page.** Python-Markdown passes a block-level HTML element through untouched. Wrap the chart in a `<div>` so its contents are left alone:

```html
<div>
<auto-visualizer>
  <script type="application/json">
    { "id": "toggle", "initial": "off", "states": { "off": { "on": { "TOGGLE": { "target": "on" } } }, "on": { "on": { "TOGGLE": { "target": "off" } } } } }
  </script>
</auto-visualizer>
</div>
```

Or put the machine in `docs/machines/` and use `src`.

For fences, the meta tag has to be in `<head>`. Material lets you add to it by overriding the `extrahead` block in a custom template. Fences are unverified here: check that the code block markup your highlighter writes matches one of the three selectors above.

**Theme.** Material is expected to set `data-md-color-scheme` on `<body>`, with `slate` as its built-in dark scheme. In `docs/javascripts/statechart-theme.js`, after the helper:

```js
followSiteTheme(document.body, (body) => body.dataset.mdColorScheme === "slate")
```

If you named your own dark scheme, test for that name instead.
