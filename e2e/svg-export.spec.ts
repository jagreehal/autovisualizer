import { mkdir, readFile, writeFile } from "node:fs/promises"

import { renderMarkdown } from "../src/review/render"
import { expect, test } from "./fixtures"

/**
 * The exported SVGs, byte for byte. A diff here is a change to what a reader sees, so read it
 * before accepting it: re-record with UPDATE_GOLDENS=1, then review the changed files.
 * Chromium measures text a pixel apart on macOS and Linux, so each platform has its own set. Linux's is the one
 * CI holds the build to, and it is in the repository. Any other platform records its own the first time it runs,
 * and is held to that from then on.
 */
const GOLDENS = `e2e/goldens/${process.platform}`

/** Where each state's name and the machine's title sit, down the page. The title comes first. */
const textRows = (svg: string) => [...svg.matchAll(/<text x="[\d.]+" y="([\d.]+)"/g)].map((match) => Number(match[1]))

async function matchesGolden(name: string, svg: string) {
  // The title has a row of its own, on every platform: half its height and half a state's fit between them.
  const [title = 0, ...rest] = textRows(svg)
  expect(Math.min(...rest) - title, "the title is clear of the chart").toBeGreaterThan(30)
  const path = `${GOLDENS}/${name}`
  if (process.env.UPDATE_GOLDENS) {
    await mkdir(GOLDENS, { recursive: true })
    await writeFile(path, svg)
  }
  const recorded = await readFile(path, "utf8").catch(() => undefined)
  if (recorded === undefined && !process.env.CI && process.platform !== "linux") {
    await mkdir(GOLDENS, { recursive: true })
    await writeFile(path, svg)
    test.info().annotations.push({ type: "golden", description: `recorded ${path}: nothing to compare with yet` })
  }
  const golden = recorded ?? (await readFile(path, "utf8").catch(() => undefined))
  if (svg !== golden) {
    // Keep what this platform drew: CI uploads test-results/, so the Linux set can be recorded from a Mac.
    await mkdir(`test-results/${GOLDENS}`, { recursive: true })
    await writeFile(`test-results/${path}`, svg)
  }
  expect(svg, `${path} changed; re-record with UPDATE_GOLDENS=1 and review the diff`).toBe(golden)
}

test.describe("SVG export", () => {
  test("Markdown rendering reports an unwritable output and exports the next chart", async () => {
    const testInfo = test.info()
    const blocked = testInfo.outputPath("blocked.svg")
    const markdown = testInfo.outputPath("charts.md")
    await mkdir(blocked, { recursive: true })
    const chart = (image: string) =>
      [
        `![Door](${image})`,
        "<details>",
        "",
        "```statechart",
        '{"id":"door","initial":"closed","states":{"closed":{}}}',
        "```",
        "</details>"
      ].join("\n")
    await writeFile(markdown, [chart("blocked.svg"), chart("door.svg")].join("\n\n"))

    const result = await renderMarkdown([markdown], "public/embed")
    expect(result.failed).toEqual([expect.stringContaining("blocked.svg")])
    expect(result.written).toEqual([testInfo.outputPath("door.svg")])
  })

  test("Markdown rendering reports a broken chart and exports the next chart", async () => {
    const testInfo = test.info()
    await mkdir(testInfo.outputDir, { recursive: true })
    const markdown = testInfo.outputPath("charts.md")
    await writeFile(
      markdown,
      [
        "![Broken](broken.svg)",
        "<details>",
        "",
        "```statechart",
        'throw new Error("broken chart")',
        "```",
        "</details>",
        "",
        "![Door](door.svg)",
        "<details>",
        "",
        "```statechart",
        '{"id":"door","initial":"closed","states":{"closed":{}}}',
        "```",
        "</details>"
      ].join("\n")
    )

    const result = await renderMarkdown([markdown], "public/embed")
    expect(result.failed).toEqual([expect.stringContaining("broken.svg")])
    expect(result.written).toEqual([testInfo.outputPath("door.svg")])
  })

  for (const example of ["checkout", "upload", "player"]) {
    test(`${example} exports the same SVG every time`, async ({ visualizer }) => {
      await visualizer.goto()
      await visualizer.loadExample(example)
      await expect(visualizer.summary).toContainText(example)

      const { name, text } = await visualizer.saveAs("Export", "SVG image")

      expect(name).toMatch(/\.svg$/)
      await matchesGolden(`${example}.svg`, text)
    })
  }

  test("the animated SVG steps through what was simulated", async ({ visualizer }) => {
    await visualizer.goto()
    for (const event of ["ADD_ITEM", "CHECKOUT"]) await visualizer.canvas.send(event)

    const { name, text } = await visualizer.saveAs("Export", "Animated SVG")

    expect(name).toBe("checkout.animated.svg")
    expect(text).toContain("Step 3 of 3: CHECKOUT")
    await matchesGolden("checkout.animated.svg", text)
  })
})
