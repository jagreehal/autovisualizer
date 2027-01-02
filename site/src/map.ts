/** The docs as a flow: each step is a page, and each way on is what a reader wants next. */
const to = (target: string) => ({ target })

const definition = {
  id: "docs",
  initial: "start",
  states: {
    start: {
      description: "You have a flow to show",
      on: {
        "see it drawn": to("playground"),
        "put it on a page": to("embed"),
        "check a change": to("action"),
        "ask an assistant": to("agents")
      }
    },
    playground: { description: "Paste it, step through it", on: { "put it on my page": to("embed") } },
    embed: {
      description: "One tag, then walkthroughs and live runs",
      on: {
        "make it mine": to("theming"),
        "use a docs site": to("docs-sites"),
        "no scripts allowed": to("readme-and-prs"),
        "find an attribute": to("reference")
      }
    },
    action: {
      description: "See what moved in each pull request",
      on: { "show it in the README": to("readme-and-prs") }
    },
    agents: { description: "MCP, skills and WebMCP", on: { "let it drive my page": to("embed") } },
    theming: { description: "Nine looks, or your own" },
    "docs-sites": { description: "Docusaurus, VitePress, Starlight, MkDocs" },
    "readme-and-prs": { description: "Images that step by themselves" },
    reference: { description: "Everything the tag takes" }
  }
}

/** The map, and the link its current step gives. Without scripts, the list of pages under it does the same job. */
export const MAP = `<div class="docs-map not-content">
<p class="docs-map-next" role="status">This page is a chart. Click what you want to do for a link to its page.</p>
<auto-visualizer id="map" direction="right" definition='${JSON.stringify(definition)}'></auto-visualizer>
</div>`
