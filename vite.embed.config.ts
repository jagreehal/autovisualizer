import { readFileSync } from "node:fs"
import { fileURLToPath } from "node:url"

import tailwindcss from "@tailwindcss/vite"
import { defineElementsConfig } from "mountly-vite-plugin"
import { mergeConfig } from "vite"

import { METHODS, PARTS } from "./src/elements/api"

import type { Plugin } from "vite"

const page = fileURLToPath(new URL("src/elements/page.ts", import.meta.url))
const styles = fileURLToPath(new URL("src/styles.css", import.meta.url))

/** Put src/elements/page.ts in embed.js itself, so it runs before any chart loads. */
const pageScript: Plugin = {
  name: "autoviz-page-script",
  transform(code, id) {
    if (id === "\0virtual:mountly-embed")
      return `import { addMethods } from ${JSON.stringify(page)}\n${code}\naddMethods()`
  }
}

/**
 * Put the stylesheet in the chart's chunk as text, instead of the `cssUrl` mountly points at it. mountly fetches a
 * `cssUrl` at runtime, which a page whose Content Security Policy only allows scripts from the CDN blocks, leaving the
 * chart unstyled. Given `styles`, it adopts them into each shadow root with nothing to fetch.
 *
 * Runs after mountly's own `generateBundle`, which writes the `cssUrl`.
 */
const inlineStyles: Plugin = {
  name: "autoviz-inline-styles",
  generateBundle: {
    order: "post",
    handler(_options, bundle) {
      const stylesheets = Object.values(bundle).filter((output) => output.fileName.endsWith(".css"))
      if (stylesheets.length !== 1) throw new Error(`Expected one stylesheet in the embed, found ${stylesheets.length}`)
      const [sheet] = stylesheets
      if (sheet?.type !== "asset") return
      const name = sheet.fileName.split("/").at(-1) ?? ""
      const cssUrl = new RegExp(
        String.raw`cssUrl:\s*new URL\((["'])\./${name.replace(/\W/g, "\\$&")}\1,\s*import\.meta\.url\)\.href`
      )
      const chunks = Object.values(bundle).filter((output) => output.type === "chunk" && cssUrl.test(output.code))
      if (chunks.length === 0) throw new Error(`No chunk loads ${sheet.fileName}; mountly's cssUrl output changed`)
      for (const chunk of chunks) {
        if (chunk.type === "chunk")
          chunk.code = chunk.code.replace(cssUrl, `styles:${JSON.stringify(String(sheet.source))}`)
      }
      delete bundle[sheet.fileName]
    }
  }
}

/**
 * The rest of the element's API, added to what mountly writes from the props: methods in the typings, and methods,
 * CSS custom properties and parts in the manifest. Every `--autoviz-*` property is read from the stylesheet, so the
 * manifest lists exactly what the chart honours.
 */
const describeApi: Plugin = {
  name: "autoviz-api",
  generateBundle: {
    order: "post",
    handler(_options, bundle) {
      const typings = bundle["embed.d.ts"]
      const manifest = bundle["custom-elements.json"]
      if (typings?.type !== "asset" || manifest?.type !== "asset") throw new Error("mountly wrote no typings to extend")
      const members = METHODS.map((method) => `  /** ${method.description} */\n  ${method.signature};`)
      typings.source = [
        String(typings.source).trimEnd(),
        "",
        "export interface AutoVisualizerElement {",
        ...members,
        "  /** The message the chart shows in place of a drawing, while it has one. */",
        "  readonly chartError?: string;",
        "}",
        ""
      ].join("\n")

      const css = readFileSync(styles, "utf8")
      const properties = [...new Set([...css.matchAll(/var\(--autoviz-([\w-]+)/g)].map((match) => match[1]))]
      const document = JSON.parse(String(manifest.source))
      document.schemaVersion = "2.1.0"
      const [declaration] = document.modules[0].declarations
      declaration.members.push(
        ...METHODS.map((method) => ({
          kind: "method",
          name: method.name,
          description: method.description,
          return: { type: { text: method.returns } }
        }))
      )
      declaration.cssProperties = [
        ...properties.map((name) => ({ name: `--autoviz-${name}` })),
        { name: "--autoviz-loading", description: "The words shown while the chart's code loads, as a CSS string." },
        { name: "--autoviz-fit", description: "Set by the chart: the height that fits it. Read-only." }
      ]
      declaration.cssParts = PARTS
      for (const event of declaration.events)
        event.type = { text: `CustomEvent<${DETAILS.get(event.name) ?? "unknown"}>` }
      manifest.source = `${JSON.stringify(document, null, 2)}\n`
    }
  }
}

/** What each event carries, by the names embed.d.ts exports. */
const DETAILS = new Map([
  ["send", "JsonObject"],
  ["step", "NarrationStep"],
  ["chart-ready", "ChartState"],
  ["chart-change", "ChartState"],
  ["chart-error", "ChartError"]
])

// Script-tag embed: /embed/embed.js registers <auto-visualizer>. Built into public/
// before the app build, so the app deploys it.
// Shadow DOM so the host page's CSS and ours stay apart.
export default mergeConfig(
  defineElementsConfig({
    prefix: "auto",
    // Load each chart as it nears the viewport: a docs page with ten charts pays for the ones read.
    elements: { visualizer: { component: "src/elements/Statechart.tsx", trigger: "viewport:200px" } },
    shadow: true
  }),
  {
    resolve: { tsconfigPaths: true },
    plugins: [tailwindcss(), pageScript, inlineStyles, describeApi],
    worker: { format: "es" },
    publicDir: false,
    // No preload hints: an app that bundles the package moves its chunks, and the hints would ask for the old places.
    build: { outDir: "public/embed", modulePreload: false }
  }
)
