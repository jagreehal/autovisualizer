import { existsSync } from "node:fs"

const LOADER = /<script type="module" src="[^"]*embed\.js"><\/script>\n?|<style>[\s\S]*?<\/style>\n?/g
const served = (path: string) => existsSync(new URL(`../../public${path}`, import.meta.url))

/** What an example draws, when it is whole: nothing left out, no page script, and every file it names served here. */
function chartIn(code: string) {
  if (!code.includes("<auto-visualizer")) return undefined
  const chart = code.replace(LOADER, "").trim()
  const files = [...chart.matchAll(/\bsrc="([^"]+)"/g)].map(([, path = ""]) => path)
  return /…|\.\.\.|type="module"| live | tools /.test(chart) || !files.every(served) ? undefined : chart
}

/** Runs each whole example under its code, so the docs show what the code draws. */
export const withLiveExamples = (markdown: string) =>
  markdown.replace(/^```html\n([\s\S]*?)^```$/gm, (fence, code: string) => {
    const chart = chartIn(code)
    // A blank line would end the block of HTML.
    return chart === undefined
      ? fence
      : `${fence}\n\n<div class="live-example not-content">\n${chart.replace(/\n\s*\n/g, "\n")}\n</div>`
  })
