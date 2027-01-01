import { describe, expect, it } from "vitest"
import { createMachine, machineFromJSON } from "xstate"

import { toMachineGraph } from "../machine/graph"

import { sourceLink, sourceLinks } from "./source"

const BASE = "https://docs.example/guide/"
const GITHUB = "https://github.com/me/app/blob/main/{path}#L{line}"
const at = (path: string) => ({ path, line: 12, column: 3 })

describe("sourceLink", () => {
  it("fills in the template, for the web or an editor", () => {
    expect(sourceLink(GITHUB, at("src/my flow.ts"), BASE)).toEqual({
      href: "https://github.com/me/app/blob/main/src/my%20flow.ts#L12",
      label: "src/my flow.ts:12"
    })
    expect(sourceLink("vscode://file/{path}:{line}:{column}", at("/Users/me/app/flow.ts"), BASE)).toEqual({
      href: "vscode://file/Users/me/app/flow.ts:12:3",
      label: "flow.ts:12"
    })
  })

  it("keeps a local folder out of a web link", () => {
    expect(sourceLink(GITHUB, at("/Users/me/app/flow.ts"), BASE)).toBeUndefined()
    expect(sourceLink(GITHUB, at("C:\\app\\flow.ts"), BASE)).toBeUndefined()
  })

  it("gives the machine no way to choose where the link goes", () => {
    expect(sourceLink(GITHUB, at("../../../../evil/repo"), BASE)).toBeUndefined()
    expect(sourceLink("{path}", at("javascript:alert(1)"), BASE)?.href).toBe(`${BASE}javascript%3Aalert(1)`)
    expect(sourceLink("javascript:open('{path}')", at("a.ts"), BASE)).toBeUndefined()
  })
})

describe("sourceLinks", () => {
  const config = {
    id: "door",
    initial: "open",
    states: {
      open: { meta: { location: { filePath: "src/door.ts", line: 4, column: 5 } } },
      shut: { meta: { location: { filePath: "src/door.ts", line: "4" } } },
      ajar: {}
    }
  }
  it.each([
    ["code", createMachine(JSON.parse(JSON.stringify(config)))],
    ["data", machineFromJSON(JSON.parse(JSON.stringify(config)))]
  ])("reads each state's location from a machine given as %s, and skips one it can't use", (_, machine) => {
    const links = sourceLinks(toMachineGraph(machine, undefined), GITHUB, BASE)
    expect([...links.keys()]).toEqual(["door.open"])
  })
})
