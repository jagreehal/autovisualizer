# Autovisualizer

**Diagrams people can step through: state machines, workflows, any process with steps.**

<p align="center"><img src=".github/demo.svg" alt="A checkout statechart stepping from idle through cart, address and payment to confirmed" width="100%"></p>

<p align="center"><strong><a href="https://auto-visualizer.vercel.app/play">Try it in your browser →</a></strong> Paste a state machine or a Mermaid state diagram, and step through it.</p>

A flow is easier to follow when you can walk it. Autovisualizer draws a flow as a diagram, and readers click from step to step. It reads XState v6 and `@xstate/effect` machines from your code. Any other flow, such as a payment workflow or an approval process, comes in as [JSON in XState's format](#as-json) or a [Mermaid state diagram](#as-mermaid):

- **Docs that run.** One script tag puts a live diagram in a docs site, blog or Markdown page. Your readers send events and watch it move.
- **Reviews that show the change.** A GitHub Action comments on each pull request that changes a machine, in XState code or JSON, with a before → after statechart and a warning when a state or transition goes away. When an agent or a teammate changes a flow, everyone can see what moved and check it.
- **v6 guards drawn.** XState v6 moves guards into transition functions. Autovisualizer reads the targets out of each function and draws them as numbered branches.
- **One source of truth.** Drawn from your code, or from what a tool reads out of it, the chart stays in step with it.

Autovisualizer is an independent community project. It is not affiliated with or endorsed by Stately, who make XState and [Stately Studio](https://stately.ai).

## Quick start

Load the script once, then put the machine inside the tag as [code](#as-code), [JSON](#as-json) or [Mermaid](#as-mermaid), or [link to a file](#from-a-file).

### As code

```html
<script type="module" src="https://cdn.jsdelivr.net/npm/autovisualizer@0.14.0/public/embed/embed.js"></script>
<style>auto-visualizer { display: flow-root; height: 480px }</style>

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

The inner `<script>` keeps the source as raw text, so `<` and `>` in TypeScript survive, and the browser neither runs it nor shows it.

### As JSON

XState's [MachineJSON](docs/embed.md#a-machine-as-data), from Stately or `machineToJSON`. It draws without a worker, so it also works on a page opened from disk:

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

### As Mermaid

A [`stateDiagram-v2`](docs/embed.md#mermaid-diagrams) becomes a diagram you can step through, with no state machine in your code:

```html
<auto-visualizer>
  <script type="text/mermaid">
    stateDiagram-v2
      [*] --> Requested
      Requested --> Approved : manager approves
      Requested --> Declined : manager declines
      Approved --> Booked : travel desk books
      Booked --> [*]
      Declined --> [*]
  </script>
</auto-visualizer>
```

### From a file

```html
<auto-visualizer src="/machines/checkout.ts"></auto-visualizer>
<auto-visualizer src="/machines/checkout.machine.json"></auto-visualizer>
```

The `<style>` in the first example keeps the page still while the chart loads. Leave it out and the chart sizes itself once it has drawn. The version in the address keeps a published page on the release you tested; the snippets here name the current one.

To try a machine without a page, paste it into [the playground](https://auto-visualizer.vercel.app/play). It needs no account, and nothing is sent to a server.

## What you can do

- [Embed a statechart](docs/embed.md): a machine as code, as data or from a Mermaid diagram, in HTML or a Markdown fence.
- [Tell a machine's story](docs/embed.md#walkthroughs): a walkthrough with a note per step, narrated if you like.
- [Show a change](docs/embed.md#show-a-change): draw a machine against its earlier version.
- [Follow a running machine](docs/embed.md#follow-a-running-machine): a chart that moves with a real actor.
- [Drive a chart from script](docs/embed.md#driving-a-chart-from-script): wait for it, read its state, send it events.
- [Theme it](docs/theming.md): CSS custom properties, presets, contrast checks and parts.
- [Use it in a docs site](docs/docs-sites.md): recipes for Docusaurus, VitePress, Starlight and MkDocs Material.
- [Put charts in READMEs, issues and pull requests](docs/readme-and-prs.md): SVG images where scripts don't run.
- [Review machine changes in pull requests](docs/action.md): a GitHub Action that comments with a before → after statechart.
- [Hand a chart to an agent](docs/agents.md): an MCP server for chats, skills for coding agents, and WebMCP tools on a page.
- [Use the playground](docs/playground.md): paste a machine, share links and exports.

Also:

- [Accessibility](docs/accessibility.md): the chart in words, keyboard use, motion and contrast.
- [Security](docs/security.md): Content Security Policy and self-hosting.
- [Reference](docs/reference.md): every attribute, property, event, method, CSS property and part.
- [All documentation](docs/README.md), also as [a site with search and running examples](https://auto-visualizer.vercel.app/docs/).

## Install from npm

The script tag is all a page needs. For TypeScript types, or to self-host the embed, install the package:

```bash
npm install autovisualizer
```

Everything the element needs is bundled, so this installs no dependencies. `import "autovisualizer"` registers the element and types it. See [Driving a chart from script](docs/embed.md#typescript).

## Browser support

Tested in Chromium, with the element and phone tests in Firefox and WebKit too: see [CONTRIBUTING](CONTRIBUTING.md#browsers).

The embed needs a browser with ES modules, shadow DOM, CSS `light-dark()` and relative colour syntax.

## Use it with your assistant

**[Add to Claude](https://claude.ai/customize/connectors?modal=add-custom-connector&connectorName=Autovisualizer&connectorUrl=https%3A%2F%2Fauto-visualizer.vercel.app%2Fmcp)** · [Cursor, VS Code and more](docs/agents.md#connect-the-mcp-server)

Ask for a statechart, and a chat that shows MCP Apps draws it there, to step through. A terminal gets it in words. It needs no account:

```bash
# Claude Code
claude mcp add --transport http --scope user autovisualizer https://auto-visualizer.vercel.app/mcp

# Codex
codex mcp add autovisualizer --url https://auto-visualizer.vercel.app/mcp
```

Two [agent skills](skills) teach a coding agent to use it in your code. `embed-statechart` writes `<auto-visualizer>` embeds, and `statechart-review` sets up the pull-request action:

```bash
npx skills add jagreehal/autovisualizer                            # both, or pick from the list
npx skills add jagreehal/autovisualizer --skill embed-statechart   # one
```

The docs are also listed for language models in [`llms.txt`](public/llms.txt).

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md) to set up a checkout and run the checks. To report a vulnerability, see [SECURITY.md](SECURITY.md).

## Licence

Apache-2.0. See [NOTICE](NOTICE).
