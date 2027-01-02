# Autovisualizer documentation

Autovisualizer draws state machines, workflows and other processes as diagrams you can step through. It reads XState v6 and `@xstate/effect` code, JSON in XState's format and Mermaid state diagrams. These pages are grouped by what you need from them.

## Tutorial

Start here if you have not used it before.

- [Quick start](../README.md#quick-start): one script tag and one `<auto-visualizer>` on a page.
- [The playground](https://auto-visualizer.vercel.app/play): paste a state machine or a Mermaid state diagram and step through it, with nothing to install.

## How-to guides

- [Embed a statechart](embed.md): machines as code, data or Mermaid, Markdown fences, walkthroughs, diffs, live machines, narration, loading and errors, and driving a chart from script.
- [Theming](theming.md): colours, presets, contrast checks, forced colours and parts.
- [Docs sites](docs-sites.md): recipes for Docusaurus, VitePress, Astro Starlight and MkDocs Material.
- [READMEs, issues and pull requests](readme-and-prs.md): SVG images where scripts don't run.
- [Review machine changes in pull requests](action.md): the GitHub Action, its inputs and outputs, and the command line.
- [Agents](agents.md): connect the MCP server, install the skills, and offer a chart through WebMCP.
- [The playground](playground.md): pasting a machine, sharing and exports.

## Reference

- [Reference](reference.md): every attribute, property, event, method, CSS property and part. Generated from the element's manifest.
- [Changelog](../CHANGELOG.md): what changed in each release.

## Explanation

- [Accessibility](accessibility.md): the chart in words, announcements, keyboard, motion and contrast, and what has been tested.
- [Security](security.md): what runs where, Content Security Policy, and self-hosting.

## Contributing

- [Contributing](../CONTRIBUTING.md): set up a checkout, run the checks, add a changeset.
- [Reporting a vulnerability](../SECURITY.md).
