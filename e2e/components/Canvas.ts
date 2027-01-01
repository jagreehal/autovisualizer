import type { Locator, Page } from "@playwright/test"

/** The statechart canvas: states, event pills and the canvas tool bar. */
export class Canvas {
  readonly root: Locator

  constructor(page: Page) {
    this.root = page.getByRole("region", { name: "Statechart" })
  }

  state(name: string): Locator {
    return this.root.getByRole("group", { name, exact: true })
  }

  /** The event pill a user can click right now (its source state is active). */
  event(label: string, branch?: number): Locator {
    const name = branch === undefined ? label : `${label} (branch ${branch})`
    return this.root.getByRole("button", { name, exact: true, disabled: false })
  }

  /** Every pill for `label`, enabled or not. */
  pills(label: string): Locator {
    return this.root.getByRole("button", { name: label, exact: true })
  }

  async send(label: string, branch?: number) {
    await this.event(label, branch).click()
  }

  async reset() {
    await this.root.getByRole("button", { name: "Reset simulation" }).click()
  }

  async undo() {
    await this.root.getByRole("button", { name: "Undo the last event" }).click()
  }

  /** Where the machine is and what it has taken, from the element itself. */
  async run() {
    return this.root
      .locator("auto-visualizer")
      .evaluate((chart: Chart) => ({ ...chart.getState(), run: chart.getRun() }))
  }
}

type Chart = HTMLElement & {
  getState(): { active: Array<string>; context: unknown; done: boolean }
  getRun(): Array<{ event?: { type: string }; value: unknown }>
}
