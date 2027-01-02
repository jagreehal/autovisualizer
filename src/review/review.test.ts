import { execFileSync } from "node:child_process"
import { mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { Effect } from "effect"
import { decompressFromEncodedURIComponent } from "lz-string"
import { describe, expect, it } from "vitest"

import { renderReviewMarkdown } from "./markdown"
import { buildReview, machineCode, reviewSources } from "./review"

const machine = (states: string) => `
import { createMachine } from "xstate"
import { Client, track } from "./analytics"
track("loaded")
new Client().start()
export const door = createMachine({ id: "door", initial: "closed", states: { ${states} } })`

const before = machine(`closed: { on: { OPEN: { target: "open" } } }, open: { on: { CLOSE: { target: "closed" } } }`)
const after = machine(
  `closed: { on: { OPEN: { target: "open" }, LOCK: { target: "locked" } } }, open: {}, locked: {}, jammed: {}`
)

describe("review", () => {
  it("reports changes to the input passed to the initial state", async () => {
    const upload = (fileName: string) => `
      import { createMachine } from "xstate"
      export const upload = createMachine({
        id: "upload",
        initial: { target: "uploading", input: { fileName: "${fileName}" } },
        context: { currentFile: "" },
        states: {
          uploading: { entry: ({ input }) => ({ context: { currentFile: input.fileName } }) }
        }
      })
    `
    const { machines, error } = await Effect.runPromise(reviewSources(upload("report.pdf"), upload("invoice.pdf")))
    expect(error).toBeUndefined()
    expect(machines[0]?.kind).toBe("changed")
    expect(machines[0]?.behaviorChanged).toEqual([expect.stringContaining("initial")])
  })

  it("diffs states and transitions, with stand-ins for the file's own imports", async () => {
    const { machines, error } = await Effect.runPromise(reviewSources(before, after))
    expect(error).toBeUndefined()
    expect(machines).toMatchObject([
      {
        id: "door",
        kind: "changed",
        statesAdded: ["locked", "jammed"],
        transitionsAdded: ["closed --LOCK--> locked"],
        transitionsRemoved: ["open --CLOSE--> closed"],
        newlyUnreachable: ["jammed"]
      }
    ])
  })

  it("renders a high-risk comment with a highlighted statechart", async () => {
    const { machines } = await Effect.runPromise(reviewSources(before, after))
    const markdown = renderReviewMarkdown({
      base: "main",
      head: "HEAD",
      risk: "high",
      files: [{ path: "src/door.ts", status: "modified", machines }]
    })
    expect(markdown).toContain("**Merge risk:** 🔴 High")
    expect(markdown).toContain("```mermaid\nstateDiagram-v2")
    expect(markdown).toMatch(/class s\d+ added\n {2}class s\d+ warn/)
    expect(markdown).toContain("- open --CLOSE--> closed")
  })

  it("reports a file it can't evaluate instead of skipping it", async () => {
    const { error } = await Effect.runPromise(reviewSources(undefined, `createMachine({ id: "x" `))
    expect(error).toBeDefined()
  })

  it("reports a second machine that fails to construct after the first one succeeds", async () => {
    const withBrokenMachine = `${before}
      export const alarm = createMachine({
        id: "alarm",
        initial: "armed",
        states: { armed: { on: { DISARM: { target: "disarmed" } } } }
      })
    `
    const { error } = await Effect.runPromise(reviewSources(before, withBrokenMachine))
    expect(error).toEqual(expect.stringContaining("disarmed"))

    // Code that only fails because its imports are stand-ins says nothing about the machines.
    const started = await Effect.runPromise(reviewSources(before, `${before}\nthrow new Error("no DATABASE_URL")`))
    expect(started).toMatchObject({ machines: [{ kind: "unchanged" }], error: undefined })
  })

  it("does not report a later machine as removed when construction stops early", async () => {
    const source = (target: string) => `
      ${before}
      export const alarm = createMachine({
        id: "alarm",
        initial: "armed",
        states: { armed: { on: { DISARM: { target: "${target}" } } }, disarmed: {} }
      })
      export const light = createMachine({
        id: "light",
        initial: "off",
        states: { off: {} }
      })
    `
    const result = await Effect.runPromise(reviewSources(source("disarmed"), source("disramed")))
    expect(result.error).toContain("disramed")
    expect(result.machines).not.toContainEqual(expect.objectContaining({ id: "light", kind: "removed" }))
  })

  it("does not report a later machine as added when the base stopped building early", async () => {
    const source = (target: string) => `
      ${before}
      export const alarm = createMachine({
        id: "alarm",
        initial: "armed",
        states: { armed: { on: { DISARM: { target: "${target}" } } }, disarmed: {} }
      })
      export const light = createMachine({
        id: "light",
        initial: "off",
        states: { off: {} }
      })
    `
    const result = await Effect.runPromise(reviewSources(source("disramed"), source("disarmed")))
    expect(result.machines).not.toContainEqual(expect.objectContaining({ id: "light", kind: "added" }))
    expect(result.error).toMatch(/^Before this change: [^]*disramed/)
  })

  it("reports a state that became unreachable after a child consumed its only incoming event", async () => {
    const source = (consume: boolean) => `
      import { createMachine } from "xstate"
      export const checkout = createMachine({
        id: "checkout",
        initial: "address",
        on: { CANCEL: { target: ".cancelled" } },
        states: {
          address: { ${consume ? 'on: { CANCEL: { target: "confirmCancel" } }' : ""} },
          confirmCancel: { on: { CANCEL: { target: "address" } } },
          cancelled: { type: "final" }
        }
      })
    `
    const { machines, error } = await Effect.runPromise(reviewSources(source(false), source(true)))
    expect(error).toBeUndefined()
    expect(machines[0]?.newlyUnreachable).toContain("cancelled")
  })

  it("reports a changed outer guard around a nested transition", async () => {
    const pickup = (permission: string) =>
      machine(`closed: { on: { PICK_UP: ({ event }) => {
        if (event.${permission}) {
          if (event.pinIsValid) return { target: "open" }
        }
      } } }, open: {}`)
    const { machines, error } = await Effect.runPromise(reviewSources(pickup("isOwner"), pickup("isStaff")))
    expect(error).toBeUndefined()
    expect(machines[0]?.kind).toBe("changed")
    expect(machines[0]?.behaviorChanged.join("\n")).toContain("isStaff")
  })

  it("reports a changed early-return condition that controls whether a door opens", async () => {
    const pickup = (permission: string) =>
      machine(`closed: { on: { PICK_UP: ({ event }) => {
        if (!event.${permission}) return
        return { target: "open" }
      } } }, open: {}`)
    const { machines, error } = await Effect.runPromise(reviewSources(pickup("isOwner"), pickup("isStaff")))
    expect(error).toBeUndefined()
    expect(machines[0]?.kind).toBe("changed")
    expect(machines[0]?.behaviorChanged.join("\n")).toContain("isStaff")
  })
})

describe("MachineJSON files", () => {
  const json = (states: string) => `{ "id": "door", "initial": "closed", "states": { ${states} } }`

  it("reviews a machine.json like the code that built it", async () => {
    const code = (text: string) => Effect.runPromise(machineCode("machines/door.machine.json", text))
    const { machines } = await Effect.runPromise(
      reviewSources(
        await code(json(`"closed": { "on": { "OPEN": { "target": "open" } } }, "open": {}`)),
        await code(json(`"closed": { "on": { "OPEN": { "target": "open" } } }, "open": {}, "locked": {}`))
      )
    )
    expect(machines).toMatchObject([{ id: "door", kind: "changed", statesAdded: ["locked"] }])
  })

  it("skips JSON that isn't a machine", async () => {
    expect(await Effect.runPromise(machineCode("package.json", `{ "name": "x" }`))).toBeUndefined()
  })

  it("reviews a literal MachineJSON target even when the transition also updates context", async () => {
    const source = (target: string) =>
      Effect.runPromise(
        machineCode(
          "door.json",
          json(`"closed": { "on": { "OPEN": { "target": "${target}", "context": { "count": 1 } } } },
                "open": {}, "locked": {}`)
        )
      )
    const { machines, error } = await Effect.runPromise(reviewSources(await source("open"), await source("locked")))
    expect(error).toBeUndefined()
    expect(machines[0]).toMatchObject({
      kind: "changed",
      transitionsRemoved: ["closed --OPEN--> open"],
      transitionsAdded: ["closed --OPEN--> locked"]
    })
  })
})

describe("changed states", () => {
  it("draws the incoming transition at both locations of a moved state", async () => {
    const source = (location: "checkout" | "account") => `
      import { createMachine } from "xstate"
      export const app = createMachine({
        id: "app",
        initial: "checkout",
        on: { SIGN_IN: { target: "#signIn" } },
        states: {
          checkout: { initial: "cart", states: { cart: {}, ${location === "checkout" ? 'signIn: { id: "signIn" }' : ""} } },
          account: { initial: "profile", states: { profile: {}, ${location === "account" ? 'signIn: { id: "signIn" }' : ""} } }
        }
      })`
    const { machines, error } = await Effect.runPromise(reviewSources(source("checkout"), source("account")))
    expect(error).toBeUndefined()
    const diagram = machines[0]?.mermaid ?? ""
    const removed = /class (s\d+) removed/.exec(diagram)?.[1]
    expect(removed).toBeDefined()
    expect(diagram).toContain(`--> ${removed}: − SIGN_IN`)
  })

  it("reports a state key rename even when the state keeps its explicit id", async () => {
    const source = (key: string) =>
      machine(`
      closed: { on: { OPEN: { target: "#opened" } } },
      ${key}: { id: "opened" }
    `)
    const { machines, error } = await Effect.runPromise(reviewSources(source("open"), source("opened")))
    expect(error).toBeUndefined()
    expect(machines).toMatchObject([
      { id: "door", kind: "changed", statesChanged: ["opened: renamed from open to opened"] }
    ])
  })

  it("reports a state moving to another parent while keeping its explicit id", async () => {
    const source = (location: "checkout" | "account") => `
      import { createMachine } from "xstate"
      export const app = createMachine({
        id: "app",
        initial: "checkout",
        on: {
          CHECKOUT: { target: ".checkout" },
          ACCOUNT: { target: ".account" },
          SIGN_IN: { target: "#signIn" }
        },
        states: {
          checkout: { initial: "cart", states: { cart: {}, ${location === "checkout" ? 'signIn: { id: "signIn" }' : ""} } },
          account: { initial: "profile", states: { profile: {}, ${location === "account" ? 'signIn: { id: "signIn" }' : ""} } }
        }
      })`
    const { machines, error } = await Effect.runPromise(reviewSources(source("checkout"), source("account")))
    expect(error).toBeUndefined()
    expect(machines[0]).toMatchObject({
      kind: "changed",
      statesChanged: ["signIn: moved from checkout to account"]
    })
    // Drawn in both places, each marked.
    expect(machines[0]?.mermaid?.match(/state "signIn"/g)).toHaveLength(2)
    expect(machines[0]?.mermaid).toMatch(/class s\d+ added\n\s*class s\d+ removed/)
  })

  it("reports a state that changed kind", async () => {
    const { machines } = await Effect.runPromise(
      reviewSources(machine(`closed: {}, open: {}`), machine(`closed: {}, open: { type: "final" }`))
    )
    expect(machines).toMatchObject([{ id: "door", kind: "changed", statesChanged: ["open: atomic → final"] }])
  })

  it("reports a machine that now starts somewhere else", async () => {
    const { machines } = await Effect.runPromise(
      reviewSources(
        machine(`closed: {}, open: {}`),
        machine(`closed: {}, open: {}`).replace(`initial: "closed"`, `initial: "open"`)
      )
    )
    expect(machines).toMatchObject([{ id: "door", kind: "changed", statesChanged: ["door: initial closed → open"] }])
  })
})

describe("changed behaviour", () => {
  it("reports replacing an automatic transition with an event named always", async () => {
    const { machines } = await Effect.runPromise(
      reviewSources(
        machine('closed: { always: { target: "open" } }, open: {}'),
        machine('closed: { on: { always: { target: "open" } } }, open: {}')
      )
    )
    expect(machines[0]).toMatchObject({ kind: "changed" })
  })

  it("reports a whitespace change inside a guard's regular expression", async () => {
    const source = (pattern: string) =>
      machine(`closed: { on: { OPEN: ({ event }) => {
        if (/${pattern}/.test(event.code)) return { target: "open" }
        return { target: "closed" }
      } } }, open: {}`)
    const { machines, error } = await Effect.runPromise(reviewSources(source("A B"), source("A  B")))
    expect(error).toBeUndefined()
    expect(machines[0]).toMatchObject({ kind: "changed" })
  })

  it("reports a cycle that loses its only entrance from the initial state", async () => {
    const cycle = 'open: { on: { LOCK: { target: "locked" } } }, locked: { on: { OPEN: { target: "open" } } }'
    const { machines } = await Effect.runPromise(
      reviewSources(machine(`closed: { on: { OPEN: { target: "open" } } }, ${cycle}`), machine(`closed: {}, ${cycle}`))
    )
    expect(machines[0]?.newlyUnreachable).toEqual(["open", "locked"])
  })

  const upload = (guard: string, delay: number, src: string, comment = "") => `
import { createMachine } from "xstate"
import { store, persist } from "./store"
export const upload = createMachine({ id: "upload", initial: "ready", context: { tries: 0 }, states: {
  ready: { after: { ${delay}: { target: "failed" } }, on: { GO: { target: "sending" } } },
  sending: { entry: ${src}, invoke: { src: ${src} }, on: { FAIL: ({ context }) => { ${comment}
    if (context.tries >= ${guard}) return { target: "failed" }
    return { target: "ready" }
  } } },
  failed: { type: "final" } } })`
  const review = async (after: string) => {
    const { machines } = await Effect.runPromise(reviewSources(upload("2", 60000, "store"), after))
    return machines[0]
  }

  it("reports a condition and a delay that changed, as changes and not as losses", async () => {
    const changed = await review(upload("5", 30000, "store"))
    expect(changed).toMatchObject({
      kind: "changed",
      transitionsRemoved: [],
      behaviorChanged: [
        "ready --after--> failed: after 60000ms → after 30000ms",
        "sending --FAIL--> failed: when context.tries >= 2 → when context.tries >= 5"
      ]
    })
  })

  it("names an imported action and actor that were swapped for others", async () => {
    expect(await review(upload("2", 60000, "persist"))).toMatchObject({
      transitionsRemoved: [],
      behaviorChanged: ["sending on entry: store → persist", "sending invokes: store → persist"]
    })
  })

  it("reports a whitespace change inside a guard's string literal", async () => {
    const source = (code: string) =>
      machine(`
      closed: { on: { OPEN: ({ event }) => {
        if (event.code === "${code}") return { target: "open" }
        return { target: "closed" }
      } } }, open: {}
    `)
    const { machines } = await Effect.runPromise(reviewSources(source("A B"), source("A  B")))
    expect(machines[0]).toMatchObject({ kind: "changed" })
  })

  it("reports reordered branches when both conditions can match", async () => {
    const first = 'if (event.hasKey) return { target: "open" };'
    const second = 'if (event.isBlocked) return { target: "locked" };'
    const source = (branches: string) =>
      machine(`
      closed: { on: { OPEN: ({ event }) => {
        ${branches}
        return { target: "closed" }
      } } }, open: {}, locked: {}
    `)
    const { machines } = await Effect.runPromise(reviewSources(source(first + second), source(second + first)))
    expect(machines[0]).toMatchObject({ kind: "changed" })
  })

  it("reports an action that now runs twice on entry", async () => {
    const source = (count: number) =>
      Effect.runPromise(
        machineCode(
          "door.json",
          JSON.stringify({
            id: "door",
            initial: "closed",
            states: { closed: { entry: Array.from({ length: count }, () => ({ type: "track" })) } }
          })
        )
      )
    const { machines, error } = await Effect.runPromise(reviewSources(await source(1), await source(2)))
    expect(error).toBeUndefined()
    expect(machines[0]).toMatchObject({ kind: "changed" })
  })

  it("reports a reordered guard when two branches share a destination", async () => {
    const key = 'if (event.hasKey) return { target: "open" };'
    const blocked = 'if (event.isBlocked) return { target: "locked" };'
    const admin = 'if (event.isAdmin) return { target: "open" };'
    const source = (branches: string) =>
      machine(`
      closed: { on: { OPEN: ({ event }) => {
        ${branches}
        return { target: "closed" }
      } } }, open: {}, locked: {}
    `)
    const { machines, error } = await Effect.runPromise(
      reviewSources(source(key + blocked + admin), source(key + admin + blocked))
    )
    expect(error).toBeUndefined()
    expect(machines[0]).toMatchObject({ kind: "changed" })
  })

  it("reports moving an inline entry action before a named entry action", async () => {
    const source = (entry: string) =>
      Effect.runPromise(
        machineCode(
          "door.json",
          `{ "id": "door", "initial": "closed", "states": { "closed": { "entry": [${entry}] } } }`
        )
      )
    const named = '{"type":"track"}'
    const inline = '{"@code":"function record() {}","@lang":"ts"}'
    const { machines, error } = await Effect.runPromise(
      reviewSources(await source(`${named},${inline}`), await source(`${inline},${named}`))
    )
    expect(error).toBeUndefined()
    expect(machines[0]).toMatchObject({ kind: "changed" })
  })

  it("never calls a rewritten transition unchanged, even when it can't say how it changed", async () => {
    const source = (tries: string) =>
      machine(`closed: { on: { OPEN: ({ context }) => ({ target: "open", context: { tries: ${tries} } }) } }, open: {}`)
    const review = async (now: string) =>
      (await Effect.runPromise(reviewSources(source("context.tries + 1"), source(now)))).machines[0]
    expect((await review("0"))?.behaviorChanged).toEqual(["closed --OPEN-->: its definition changed"])
    expect((await review("context.tries /* so far */\n + 1"))?.kind).toBe("unchanged")
  })

  it("leaves a machine alone when only its comments changed", async () => {
    expect(await review(upload("2", 60000, "store", "// twice is enough"))).toMatchObject({ kind: "unchanged" })
  })

  it("reports a regex character-class change in a transition's context update", async () => {
    const source = (pattern: string) =>
      machine(
        `closed: { on: { OPEN: () => ({ target: "open", context: { valid: /${pattern}/.test("A,B") } }) } }, open: {}`
      )
    const { machines, error } = await Effect.runPromise(reviewSources(source("^[A-Z,]+$"), source("^[A-Z]+$")))
    expect(error).toBeUndefined()
    expect(machines[0]).toMatchObject({
      kind: "changed",
      behaviorChanged: ["closed --OPEN-->: its definition changed"]
    })
  })

  it("reports moving an increment between operands in a transition's context update", async () => {
    const source = (expression: string) =>
      machine(`closed: { on: { OPEN: () => {
        let left = 1, right = 2
        return { target: "open", context: { total: ${expression} } }
      } } }, open: {}`)
    const { machines, error } = await Effect.runPromise(
      reviewSources(source("left + ++right"), source("left++ + right"))
    )
    expect(error).toBeUndefined()
    expect(machines[0]).toMatchObject({
      kind: "changed",
      behaviorChanged: ["closed --OPEN-->: its definition changed"]
    })
  })

  it("reports a change to which quotation marks a transition accepts", async () => {
    const source = (quote: string) =>
      machine(
        `closed: { on: { OPEN: ({ event }) => ({
          target: "open",
          context: { quoted: /^${quote}[A-Z]+${quote}$/.test(event.code) }
        }) } }, open: {}`
      )
    const { machines, error } = await Effect.runPromise(reviewSources(source("'"), source('"')))
    expect(error).toBeUndefined()
    expect(machines[0]).toMatchObject({
      kind: "changed",
      behaviorChanged: ["closed --OPEN-->: its definition changed"]
    })
  })

  it("reports changes to a description stored in machine context", async () => {
    const source = (description: string) =>
      `import { createMachine } from "xstate"
       export const ticket = createMachine({
         id: "ticket", initial: "draft", states: { draft: {} },
         context: { ticket: { description: ${JSON.stringify(description)} } }
       })`
    const { machines, error } = await Effect.runPromise(reviewSources(source("New ticket"), source("Untitled ticket")))
    expect(error).toBeUndefined()
    expect(machines[0]).toMatchObject({
      kind: "changed",
      behaviorChanged: ["ticket context: its definition changed"]
    })
  })

  it("reads named guards, actions and actors in a definition", async () => {
    const json = (guard: string, entry: string, src: string) =>
      `{ "id": "door", "initial": "shut", "states": { "shut": { "entry": [{ "type": "${entry}" }], "invoke": [{ "src": "${src}", "id": "x" }], "on": { "OPEN": { "target": "open", "guard": { "type": "${guard}" } } } }, "open": {} } }`
    const code = (text: string) => Effect.runPromise(machineCode("door.json", text))
    const { machines } = await Effect.runPromise(
      reviewSources(await code(json("hasKey", "lock", "watch")), await code(json("hasCode", "seal", "listen")))
    )
    expect(machines[0]?.behaviorChanged).toEqual([
      "shut --OPEN--> open: when hasKey → when hasCode",
      "shut on entry: lock → seal",
      "shut invokes: watch → listen"
    ])
  })
})

describe("the link to the change", () => {
  const render = async (source: string) => {
    const { machines } = await Effect.runPromise(reviewSources(before, source))
    return renderReviewMarkdown(
      { base: "main", head: "HEAD", risk: "high", files: [{ path: "src/door.ts", status: "modified", machines }] },
      { appUrl: "https://app.example/" }
    )
  }

  it("carries both versions, and the picture has what was removed", async () => {
    const markdown = await render(after)
    const hash = /app\.example\/play#s1=([^)]+)\)/.exec(markdown)?.[1] ?? ""
    const session = JSON.parse(decompressFromEncodedURIComponent(hash))
    expect(JSON.parse(session.code).states).toHaveProperty("locked")
    expect(session.base.states.open.on).toHaveProperty("CLOSE")
    expect(markdown).toMatch(/s\d+ --> s\d+: − CLOSE/)
    expect(markdown).toMatch(/s\d+ --> s\d+: \+ LOCK/)
  })

  it("is there for a machine too large to draw in the comment", async () => {
    const many = Array.from({ length: 61 }, (_, i) => `s${i}: {}`).join(", ")
    const markdown = await render(machine(`closed: {}, ${many}`))
    expect(markdown).not.toContain("```mermaid")
    expect(markdown).toContain("[Open the change](https://app.example/play#s1=")
  })
})

describe("untrusted names", () => {
  it("escapes a machine id inside the comment's HTML", async () => {
    const hostile = machine(`closed: {}`).replace(`id: "door"`, `id: "<img src=x onerror=alert(1)>"`)
    const { machines } = await Effect.runPromise(reviewSources(undefined, hostile))
    const markdown = renderReviewMarkdown({
      base: "main",
      head: "HEAD",
      risk: "low",
      files: [{ path: "src/<b>door</b>.ts", status: "added", machines }]
    })
    const summary = markdown.split("\n").find((line) => line.startsWith("<summary>🗺️"))
    expect(summary).toContain("&lt;img src=x onerror=alert(1)&gt;")
    expect(summary).toContain("src/&lt;b&gt;door&lt;/b&gt;.ts")
    expect(summary).not.toMatch(/<img|<b>/)
  })
})

describe("buildReview", () => {
  it("reports a removed transition in a MachineJSON file with a non-ASCII name", async () => {
    const cwd = mkdtempSync(join(tmpdir(), "review-path-"))
    const run = (...args: ReadonlyArray<string>) => execFileSync("git", args, { cwd, stdio: "pipe" })
    const path = "paiement-sécurisé.machine.json"
    try {
      run("init", "-q", "-b", "main")
      run("config", "core.quotePath", "true")
      const commit = (closed: { readonly on?: { readonly OPEN: { readonly target: string } } }) => {
        writeFileSync(
          join(cwd, path),
          JSON.stringify({ id: "payment", initial: "closed", states: { closed, open: {} } })
        )
        run("add", "--", path)
        run("-c", "user.name=t", "-c", "user.email=t@t", "commit", "-qm", "Update payment machine")
      }
      commit({ on: { OPEN: { target: "open" } } })
      run("checkout", "-qb", "change")
      commit({})

      const report = await buildReview({ base: "main", head: "change", cwd })
      expect(report.files).toMatchObject([
        { path, machines: [{ id: "payment", transitionsRemoved: ["closed --OPEN--> open"] }] }
      ])
      expect(report.risk).toBe("high")

      run("mv", path, `"${path}`)
      run("-c", "user.name=t", "-c", "user.email=t@t", "commit", "-qm", "Rename it")
      const renamed = await buildReview({ base: "change~1", head: "change", cwd })
      expect(renamed.files).toMatchObject([{ path: `"${path}`, previousPath: path, status: "renamed" }])
    } finally {
      rmSync(cwd, { recursive: true, force: true })
    }
  })

  it("reviews the branch against where it left the base, not the base's later commits", async () => {
    const cwd = mkdtempSync(join(tmpdir(), "review-"))
    const run = (...args: ReadonlyArray<string>) => execFileSync("git", args, { cwd, stdio: "pipe" })
    const commit = (path: string, text: string) => {
      writeFileSync(join(cwd, path), text)
      run("add", path)
      run("-c", "user.name=t", "-c", "user.email=t@t", "commit", "-qm", path)
    }
    run("init", "-q", "-b", "main")
    commit("door.ts", before)
    run("checkout", "-qb", "docs")
    commit("README.md", "# Door")
    run("checkout", "-q", "main")
    commit("door.ts", after)

    const report = await buildReview({ base: "main", head: "docs", cwd })
    expect(report.files).toEqual([])
    expect(report.risk).toBe("low")
  })
})
