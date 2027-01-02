// The embed's size budget, gzipped: what a page pays for the tag, and for the first chart it shows.
// Run after `pnpm build:embed`. Raise a budget on purpose, in the same change that needs it.
import { readdir, readFile } from "node:fs/promises"
import { gzipSync } from "node:zlib"

const KB = 1024
const BUDGETS = [
  { name: "embed.js (the script tag)", file: /^embed\.js$/, limit: 8 * KB },
  { name: "chart (loaded when a chart nears the viewport)", file: /^assets\/auto-visualizer-.*\.js$/, limit: 840 * KB },
  { name: "worker (loaded for a machine given as code)", file: /^assets\/worker-.*\.js$/, limit: 400 * KB }
]

const root = "public/embed"
const files = [...(await readdir(root)), ...(await readdir(`${root}/assets`)).map((name) => `assets/${name}`)]
let over = false
for (const { name, file, limit } of BUDGETS) {
  const found = files.filter((path) => file.test(path))
  if (found.length !== 1) throw new Error(`Expected one file for ${name}, found ${found.length}`)
  const size = gzipSync(await readFile(`${root}/${found[0]}`)).length
  const line = `${(size / KB).toFixed(1).padStart(7)} KB of ${(limit / KB).toFixed(0).padStart(4)} KB  ${name}`
  console.log(size > limit ? `OVER ${line}` : `  ok ${line}`)
  over ||= size > limit
}
if (over) process.exit(1)
