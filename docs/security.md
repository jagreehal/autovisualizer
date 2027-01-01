# Security: Content Security Policy and self-hosting

What the embed loads and runs, which Content Security Policy directives it needs, and how to serve it from your own origin.

To report a vulnerability, see [SECURITY.md](../SECURITY.md).

## What runs where

- **A machine given as data runs no code.** A MachineJSON `definition` without `@code` or `@expr`, as the attribute or in an inner `<script type="application/json">`, is drawn and stepped on the page. Nothing in it is executed.
- **A machine given as code runs in a Web Worker.** That covers `code`, an inner `<script type="text/typescript">`, a Mermaid diagram, a `statechart` fence, and a definition with `@code` or `@expr`. A chart loaded with `src` uses the worker too, whatever the file: a `.json` file is loaded there, not on the page. The worker has no access to the page's DOM. It is not a sandbox beyond that: a worker can still make network requests. Code that does not answer within 5 seconds is stopped and its worker replaced.
- **Fences are opt-in.** A page turns them on with `<meta name="auto-visualizer-fences" content="on">` in its `<head>`. Fences run their code with your page's origin, so leave the tag off pages where visitors write Markdown.

Only put code in a chart that you would put in the page yourself.

## Pin an exact version

Load an exact version, as the snippets in these docs do:

```html
<script type="module" src="https://cdn.jsdelivr.net/npm/autovisualizer@0.12.0/public/embed/embed.js"></script>
```

A range such as `@0` or `@latest` changes what your page runs when a release is published.

## Subresource Integrity does not cover everything

An `integrity` attribute on the `embed.js` script tag checks that one file. `embed.js` is small: it registers the element and then loads the rest as the reader reaches a chart. These are not covered by the hash on `embed.js`:

- the chart chunk, and the chunks for Mermaid and for machines given as data, loaded with `import()` from the `assets` folder next to `embed.js`
- the worker script, from the same folder

For a strict environment, self-host.

## Self-host the embed

The npm package carries the built embed in `public/embed`. Copy that folder to your site and load `embed.js` from your own origin:

```bash
npm install --save-exact autovisualizer
cp -r node_modules/autovisualizer/public/embed ./static/autovisualizer
```

```html
<script type="module" src="/autovisualizer/embed.js"></script>
```

Keep the folder whole. `embed.js` finds its chunks and the worker by relative address, in `assets/` beside it. The package installs no dependencies.

Served from your own origin, every script the embed loads is same-origin, and the worker starts from its own file.

## Content Security Policy

`embed.js` carries its stylesheet and its fonts, so it fetches neither.

### Tested

The end-to-end tests draw and step a chart from a `definition` on a page with this policy, where the embed is the only script origin:

```text
default-src 'none';
script-src https://cdn.jsdelivr.net;
style-src 'unsafe-inline';
connect-src 'none';
font-src data:
```

| Directive | Why |
| --- | --- |
| `script-src` with the embed's origin | `embed.js` is a module script. Its chunks are imported from the same origin. |
| `style-src 'unsafe-inline'` | `embed.js` adds a `<style>` element to the page for the tag's size and its loading line. The chart's own stylesheet is inside the script and is adopted into the shadow root. |
| `font-src data:` | The fonts are inlined as `data:` URLs. Without this the chart draws in the fallback font, and labels are measured in that font so they still fit. That case is tested too. |

The test names its own origin in `script-src`. The jsDelivr origin above is what the same policy looks like for the CDN snippet.

### Needs checking

These follow from reading the source. They are not covered by a test, so check them in your own environment before you rely on them.

| What you use | Likely directive | Why |
| --- | --- | --- |
| `src` | `connect-src` with the file's origin | The chart fetches the machine file with `fetch`. |
| A machine as code, embed on your own origin | `worker-src 'self'` (or `script-src 'self'`) | The worker is started from its own file. |
| A machine as code, embed on a CDN | `worker-src blob:`, and the CDN in `script-src` | Browsers refuse a worker from another origin, so the embed starts it from a `blob:` URL that imports the worker script from the CDN. |
| A machine as code, either way | `'unsafe-eval'` for the worker | The worker compiles the machine's source and runs it with a function constructor. Which policy governs a worker depends on how it was started, and browsers differ. |
| `audio-src`, `narrate` | `media-src` with the clips' origin, and `blob:` for a `narrate` that returns a `Blob` | Clips play through the browser's audio element. |

If your policy cannot allow `'unsafe-eval'` or `blob:` workers, give charts a `definition` in the page, not a `src`. Without `@code` or `@expr` in it, it needs no worker and runs no code.

## The playground and the MCP tool

- A playground share link carries code. The playground shows that code and does not run it until the reader presses **Run this code**. See [The playground](playground.md#share-a-session).
- The MCP tool `show-statechart` takes data only. It refuses a definition that carries code. See [Agents](agents.md#in-a-conversation-as-an-mcp-app).
- The pull-request action runs the machine files of the pull request, as your tests do, and refuses the `pull_request_target` trigger. See [the action](action.md).
