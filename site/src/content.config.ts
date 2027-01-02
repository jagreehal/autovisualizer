import { docsSchema } from "@astrojs/starlight/schema"
import { defineCollection } from "astro:content"
import { readFile, readdir } from "node:fs/promises"

import { withLiveExamples } from "./live-examples"
import { MAP } from "./map"

const ROOT = new URL("../../", import.meta.url)
const BLOB = "https://github.com/jagreehal/autovisualizer/blob/main/"

/** A link between two files of the repository, as one between two pages here, or to GitHub for a file with no page. */
const linkFrom = (folder: string, to: string, hash: string) => {
  const path = new URL(to, `file:///${folder}`).pathname.slice(1)
  if (path === "docs/README.md") return `](/docs/${hash})`
  if (path === "README.md" && hash === "#quick-start") return "](/docs/quick-start/)"
  const page = /^docs\/([\w-]+)\.md$/.exec(path)?.[1]
  return page === undefined ? `](${BLOB}${path}${hash})` : `](/docs/${page}/${hash})`
}
const RELATIVE = /\]\((?!https?:|#|\/|mailto:)([^)#\s]+)(#[^)\s]*)?\)/g

interface Page {
  readonly id: string
  readonly file: string
  readonly text: string
}

/** The pages: each file in docs/, and the README's quick start. GitHub shows the same files. */
async function pages(): Promise<ReadonlyArray<Page>> {
  const files = (await readdir(new URL("docs/", ROOT))).filter((file) => file.endsWith(".md"))
  const read = (file: string) => readFile(new URL(file, ROOT), "utf8")
  const start = /^## Quick start\n[\s\S]*?(?=^## )/m.exec(await read("README.md"))?.[0]
  if (start === undefined) throw new Error("README.md has no Quick start section")
  return [
    { id: "quick-start", file: "README.md", text: start.replace(/^#(#+ )/gm, "$1") },
    ...(await Promise.all(
      files.map(async (file) => ({
        id: file === "README.md" ? "index" : file.slice(0, -3),
        file: `docs/${file}`,
        text: await read(`docs/${file}`)
      }))
    ))
  ]
}

export const collections = {
  docs: defineCollection({
    loader: {
      name: "repository-docs",
      load: async ({ store, parseData, renderMarkdown, watcher }) => {
        const fill = async () => {
          for (const { id, file, text } of await pages()) {
            const title = /^# (.+)$/m.exec(text)?.[1]
            if (title === undefined) throw new Error(`${file} has no title`)
            const rest = text
              .replace(/^# .+\n/m, "")
              .replace(RELATIVE, (_, to: string, hash = "") =>
                linkFrom(file.slice(0, file.lastIndexOf("/") + 1), to, hash)
              )
            const home = id === "index"
            const body = home ? `${MAP}\n\n${rest}` : withLiveExamples(rest)
            const data = await parseData({
              id,
              data: { title: home ? "Where do you want to go?" : title, tableOfContents: home ? false : undefined }
            })
            store.set({ id, data, body, filePath: file, rendered: await renderMarkdown(body) })
          }
        }
        store.clear()
        await fill()
        watcher?.add(new URL("docs/", ROOT).pathname)
        watcher?.on("change", (path) => void (path.endsWith(".md") && fill()))
      }
    },
    schema: docsSchema()
  })
}
