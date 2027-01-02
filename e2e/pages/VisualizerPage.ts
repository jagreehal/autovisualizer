import { expect } from "@playwright/test"
import LZString from "lz-string"

import { Canvas } from "../components/Canvas"

import type { Locator, Page } from "@playwright/test"

export class VisualizerPage {
  readonly canvas: Canvas
  /** The box a machine is pasted into, and the examples over it. */
  readonly code: Locator
  readonly summary: Locator
  readonly notifications: Locator

  constructor(private readonly page: Page) {
    this.canvas = new Canvas(page)
    this.code = page.getByRole("region", { name: "Code", exact: true })
    this.summary = page.getByRole("status", { name: "Graph summary" })
    this.notifications = page.getByRole("region", { name: /Notifications/ })
  }

  /** Open the app with the default example and wait for its chart. */
  async goto() {
    await this.page.goto("/play")
    await this.assertLoaded()
  }

  /** Open the app on a share link carrying `code`, without running it. */
  async gotoSharedLink(code: string) {
    await this.page.goto(`/play#code=${LZString.compressToEncodedURIComponent(code)}`)
  }

  /** Open a share link carrying `code` and accept running it. */
  async gotoWithCode(code: string) {
    await this.gotoSharedLink(code)
    await this.runSharedCode()
  }

  async runSharedCode() {
    await this.page.getByRole("button", { name: "Run this code" }).click()
  }

  async assertLoaded() {
    await expect(this.summary).toBeVisible()
  }

  async openCode() {
    const button = this.page.getByRole("button", { name: "Paste", exact: true })
    if ((await button.getAttribute("aria-expanded")) !== "true") await button.click()
    await expect(this.code).toBeVisible()
  }

  async loadExample(name: string) {
    await this.openCode()
    await this.code.getByRole("button", { name, exact: true }).click()
    await expect(this.code).toBeHidden()
  }

  async paste(text: string) {
    await this.openCode()
    await this.code.getByRole("textbox").fill(text)
    await this.code.getByRole("button", { name: "Draw" }).click()
  }

  async toggleTheme() {
    await this.page.getByRole("button", { name: "Toggle theme" }).click()
  }

  /** Import a file through Open a file, as if picked from disk. */
  async openFile(name: string, contents: string) {
    await this.page.getByLabel("Open file").setInputFiles({
      name,
      mimeType: name.endsWith(".json") ? "application/json" : "text/typescript",
      buffer: Buffer.from(contents)
    })
  }

  /** Pick an item from a menu in the header. */
  async pick(menu: "Export" | "More", item: string) {
    await this.page.getByRole("button", { name: menu, exact: true }).click()
    await this.page.getByRole("menuitem", { name: item }).click()
  }

  /** Save something from a menu and return the downloaded file's name and text. */
  async saveAs(menu: "Export" | "More", item: string) {
    const download = this.page.waitForEvent("download")
    await this.pick(menu, item)
    const file = await download
    const stream = await file.createReadStream()
    const chunks: Array<Buffer> = []
    for await (const chunk of stream) chunks.push(Buffer.from(chunk))
    return { name: file.suggestedFilename(), text: Buffer.concat(chunks).toString("utf8") }
  }

  /** Export the current machine as MachineJSON and return the file's name and parsed contents. */
  async exportMachineJson() {
    const { name, text } = await this.saveAs("More", "Save as MachineJSON")
    return { name, json: JSON.parse(text) }
  }

  async copyShareLink(): Promise<string> {
    await this.pick("More", "Copy share link")
    await expect(this.notifications.getByText("Link copied")).toBeVisible()
    return this.page.evaluate(() => navigator.clipboard.readText())
  }
}
