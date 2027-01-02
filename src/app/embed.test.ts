import { describe, expect, it } from "vitest"

import { embedSnippet } from "./embed"

describe("embedSnippet", () => {
  it("writes the machine as data and the events as a walkthrough", () => {
    const html = embedSnippet(
      '{"id":"x","description":"a </script> b"}',
      ['{"type":"ADD_ITEM"}', `{"type":"PAY","card":"it's & co"}`],
      300
    )
    expect(html).toMatch(
      /^<script type="module" src="https:\/\/cdn\.jsdelivr\.net\/npm\/autovisualizer@[\d.]+\/public\/embed\/embed\.js"><\/script>\n/
    )
    expect(html).toContain("a \\u003c/script> b")
    expect(html).toContain(
      `<auto-visualizer style="display: flow-root; height: 348px" walkthrough='[{"event":"ADD_ITEM"},{"event":{"type":"PAY","card":"it&#39;s &amp; co"}}]'>\n<script type="application/json">\n{`
    )
  })

  it("is the chart alone when no event has been sent", () => {
    expect(embedSnippet("{}", [], 300)).toContain('<auto-visualizer style="display: flow-root; height: 300px">\n')
  })

  it("names the look that was chosen", () => {
    expect(embedSnippet("{}", [], 300, undefined, "ink")).toContain('height: 300px" preset="ink">')
  })
})
