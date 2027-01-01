import { readFileSync } from "node:fs"
import { join } from "node:path"

import { Effect } from "effect"
import { describe, expect, it } from "vitest"

import { evaluate } from "./evaluate"
import { machineFromJSON, machineToJSON } from "xstate"

import { codeFromDefinition } from "./definition"
import { toMachineGraph } from "./graph"
import { unreachableStates } from "./reach"
import { restore, start, step, view } from "./simulate"
import { takenEdges } from "../canvas/overlay"

const example = (name: string) => readFileSync(join(__dirname, "..", "examples", `${name}.ts`), "utf8")
const load = (code: string) =>
  Effect.runPromise(evaluate(code)).then((result) => result.machines.map((found) => found.machine))
const edges = (code: string) =>
  load(code).then(([machine]) =>
    toMachineGraph(machine!, undefined).edges.map(
      (e) => `${e.source} -${e.label}${e.inferred ? "?" : ""}-> ${e.target}`
    )
  )

describe("evaluate + graph", () => {
  it("upload: @xstate/effect setupEffect, after, function onDone and onError", async () => {
    expect(await edges(example("upload"))).toEqual([
      "choosing -CONFIRM-> sending",
      "choosing -CLOSE-> abandoned",
      "choosing -after 60000ms-> abandoned",
      "sending -PAUSE-> paused",
      "sending -done: store?-> stored",
      "sending -error: store?-> gaveUp",
      "sending -error: store?-> waiting",
      "waiting -after 2000ms-> sending",
      "paused -RESUME-> sending",
      "paused -CLOSE-> abandoned"
    ])
  })

  it("player: finds an unexported machine and keeps the parallel root", async () => {
    const [machine] = await load(example("player"))
    const graph = toMachineGraph(machine!, undefined)
    expect(graph.root).toMatchObject({ kind: "parallel" })
    expect(graph.root.children.map((c) => [c.key, c.initial])).toEqual([
      ["playback", "player.playback.stopped"],
      ["sound", "player.sound.audible"]
    ])
  })

  it("v6 guard branches: every literal target is an inferred edge; computed ones are unresolved", async () => {
    const graph = toMachineGraph(
      (
        await load(`
      import { createMachine } from 'xstate'
      const pick = (x: string) => x
      createMachine({
        id: 'pay', initial: 'editing',
        states: {
          editing: { on: {
            submit: ({ event }) => event.card ? { target: 'charging' } : { target: "paid" },
            other: ({ event }) => ({ target: pick(event.to) })
          } },
          charging: {}, paid: {}
        }
      })`)
      )[0]!,
      undefined
    )
    expect(graph.edges.map((e) => e.branch)).toEqual([1, 2])
    expect(graph.edges.map((e) => `${e.label}?-> ${e.target}`)).toEqual([
      "submit?-> pay.charging",
      "submit?-> pay.paid"
    ])
    expect(graph.unresolved).toEqual([{ source: "pay.editing", label: "other" }])
  })

  it("keeps machines when top-level code throws or never settles", async () => {
    const code = (tail: string) =>
      `import { createMachine } from 'xstate'\ncreateMachine({ initial: 'a', states: { a: {} } })\n${tail}`
    for (const tail of ["throw new Error('boom')", "await new Promise(() => {})"])
      expect((await Effect.runPromise(evaluate(code(tail)))).machines).toHaveLength(1)
  })

  it("names an id-less machine after its export", async () => {
    const [found] = (await Effect.runPromise(evaluate(example("upload")))).machines
    expect(toMachineGraph(found!.machine, found!.name).id).toBe("uploadMachine")
  })

  it("checkout example: numbered guard branches, one unreachable state", async () => {
    const graph = toMachineGraph((await load(example("checkout")))[0]!, undefined)
    expect(
      graph.edges.filter((e) => e.branch !== undefined).map((e) => `${e.label}#${e.branch}-> ${e.target}`)
    ).toEqual(["FAIL#1-> checkout.declined", "FAIL#2-> checkout.payment"])
    expect([...unreachableStates(graph)]).toEqual(["checkout.refund"])
  })

  it("reports a compile error", async () => {
    const exit = await Effect.runPromiseExit(evaluate("const = ;"))
    expect(JSON.stringify(exit)).toContain("CompileError")
  })

  it("draws every target of a MachineJSON transition that updates context", () => {
    const region = { initial: "a", states: { a: {}, b: {} } }
    const machine = machineFromJSON({
      id: "multi",
      initial: "idle",
      states: {
        idle: { on: { GO: { target: ["running.left.b", "running.right.b"], context: { count: 1 } } } },
        running: { type: "parallel", states: { left: region, right: region } }
      }
    })
    const [snapshot] = step(machine, start(machine, {}), { type: "GO" })
    expect(snapshot.value).toEqual({ running: { left: "b", right: "b" } })
    expect(toMachineGraph(machine, undefined).edges.map((edge) => edge.target)).toEqual([
      "multi.running.left.b",
      "multi.running.right.b"
    ])
  })

  it("draws literal targets returned by a function entering two parallel regions", async () => {
    const [machine] = await load(`
      import { createMachine } from "xstate"
      const region = { initial: "a", states: { a: {}, b: {} } }
      export const multi = createMachine({
        id: "multi", initial: "idle",
        states: {
          idle: { on: { GO: () => ({ target: ["running.left.b", "running.right.b"] }) } },
          running: { type: "parallel", states: { left: region, right: region } }
        }
      })
    `)
    const [snapshot] = step(machine!, start(machine!, {}), { type: "GO" })
    expect(snapshot.value).toEqual({ running: { left: "b", right: "b" } })
    const graph = toMachineGraph(machine!, undefined)
    expect(graph.edges.map((edge) => edge.target)).toEqual(["multi.running.left.b", "multi.running.right.b"])
  })

  it("does not mark a parallel region's skipped initial state reachable", () => {
    const region = { initial: "a", states: { a: {}, b: {} } }
    const machine = machineFromJSON({
      id: "multi",
      initial: "idle",
      states: {
        idle: { on: { GO: { target: "running.left.b" } } },
        running: { type: "parallel", states: { left: region, right: region } }
      }
    })
    const [snapshot] = step(machine, start(machine, {}), { type: "GO" })
    expect(snapshot.value).toEqual({ running: { left: "b", right: "a" } })
    expect([...unreachableStates(toMachineGraph(machine, undefined))]).toEqual([
      "multi.running.left.a",
      "multi.running.right.b"
    ])
  })

  it("marks both default states unreachable when one transition skips them in parallel", () => {
    const region = { initial: "fresh", states: { fresh: {}, resumed: {} } }
    const machine = machineFromJSON({
      id: "job",
      initial: "paused",
      states: {
        paused: { on: { RESUME: { target: ["running.upload.resumed", "running.index.resumed"] } } },
        running: { type: "parallel", states: { upload: region, index: region } }
      }
    })
    const [snapshot] = step(machine, start(machine, {}), { type: "RESUME" })
    expect(snapshot.value).toEqual({ running: { upload: "resumed", index: "resumed" } })
    expect([...unreachableStates(toMachineGraph(machine, undefined))].sort()).toEqual([
      "job.running.index.fresh",
      "job.running.upload.fresh"
    ])
  })

  it("keeps a shared target in every parallel branch that enters it", async () => {
    const [machine] = await load(`
      import { createMachine } from "xstate"
      export const job = createMachine({
        id: "job", initial: "paused",
        states: {
          paused: { on: { RESUME: ({ event }) => {
            if (event.rebuild) return { target: ["running.upload.resumed", "running.index.rebuild"] }
            return { target: ["running.upload.resumed", "running.index.resumed"] }
          } } },
          running: { type: "parallel", states: {
            upload: { initial: "fresh", states: { fresh: {}, resumed: {} } },
            index: { initial: "fresh", states: { fresh: {}, rebuild: {}, resumed: {} } }
          } }
        }
      })
    `)
    const [rebuilding] = step(machine!, start(machine!, {}), { type: "RESUME", rebuild: true })
    const [resuming] = step(machine!, start(machine!, {}), { type: "RESUME", rebuild: false })
    expect(rebuilding.value).toEqual({ running: { upload: "resumed", index: "rebuild" } })
    expect(resuming.value).toEqual({ running: { upload: "resumed", index: "resumed" } })
    expect([...unreachableStates(toMachineGraph(machine!, undefined))].sort()).toEqual([
      "job.running.index.fresh",
      "job.running.upload.fresh"
    ])
  })

  it("counts a region's initial state as reachable when another way in starts it there", () => {
    const region = { initial: "a", states: { a: {}, b: {} } }
    const machine = machineFromJSON({
      id: "multi",
      initial: "idle",
      states: {
        idle: { on: { LEFT: { target: "running.left.b" }, RIGHT: { target: "running.right.b" } } },
        running: { type: "parallel", states: { left: region, right: region } }
      }
    })
    expect([...unreachableStates(toMachineGraph(machine, undefined))]).toEqual([])
  })

  it("does not enter a skipped initial state on a targetless parent transition", () => {
    const machine = machineFromJSON({
      id: "job",
      initial: "paused",
      states: {
        paused: { on: { RESUME: { target: "running.resumed" } } },
        running: {
          initial: "fresh",
          on: { PROGRESS: { context: { reported: true } } },
          states: { fresh: {}, resumed: {} }
        }
      }
    })
    const [resumed] = step(machine, start(machine, {}), { type: "RESUME" })
    const [reported] = step(machine, resumed, { type: "PROGRESS" })
    expect(reported.value).toEqual({ running: "resumed" })
    expect([...unreachableStates(toMachineGraph(machine, undefined))]).toEqual(["job.running.fresh"])
  })

  it("only counts an outer event as caught when a handler is guaranteed", () => {
    const unreachable = (inner: string, region = "{}") =>
      [
        ...unreachableStates(
          toMachineGraph(
            machineFromJSON(
              JSON.parse(`{ "id": "m", "initial": "busy", "states": { "stopped": {}, "busy": {
                "type": "parallel", "on": { "STOP": { "target": "stopped" } }, "states": {
                  "one": { "initial": "a", "states": { "a": { "on": ${inner} } } },
                  "two": { "initial": "b", "states": { "b": { "on": ${region} } } } } } } }`),
              { guards: { ready: () => true } }
            ),
            undefined
          )
        )
      ].join()
    const caught = `{ "STOP": { "context": {} } }`
    expect(unreachable(caught, caught)).toBe("m.stopped")
    expect(unreachable(caught, `{ "*": { "context": {} } }`)).toBe("m.stopped")
    expect(unreachable(caught)).toBe("m.stopped")
    expect(unreachable(`{ "STOP": { "guard": { "type": "ready" }, "context": {} } }`)).toBe("")
  })

  it("marks a parallel exit unreachable when one region always handles its event", () => {
    const machine = machineFromJSON({
      id: "job",
      initial: "running",
      states: {
        running: {
          type: "parallel",
          on: { CANCEL: { target: "cancelled" } },
          states: {
            upload: {
              initial: "sending",
              states: {
                sending: { on: { CANCEL: { target: "aborting" } } },
                aborting: { on: { CANCEL: { target: "aborting" } } }
              }
            },
            indexing: { initial: "waiting", states: { waiting: {} } }
          }
        },
        cancelled: {}
      }
    })
    const [aborting] = step(machine, start(machine, {}), { type: "CANCEL" })
    const [stillAborting] = step(machine, aborting, { type: "CANCEL" })
    const running = { running: { upload: "aborting", indexing: "waiting" } }
    expect(aborting.value).toEqual(running)
    expect(stillAborting.value).toEqual(running)
    expect([...unreachableStates(toMachineGraph(machine, undefined))]).toEqual(["job.cancelled"])
  })

  it("counts the configured history fallback as reachable on first entry", async () => {
    const [machine] = await load(`
      import { createMachine } from "xstate"
      export const history = createMachine({
        id: "history", initial: "outside",
        states: {
          outside: { on: { RESTORE: { target: "group.history" } } },
          group: {
            initial: "default",
            states: { default: {}, fallback: {}, history: { type: "history", target: "fallback" } }
          }
        }
      })
    `)
    const [snapshot] = step(machine!, start(machine!, {}), { type: "RESTORE" })
    expect(snapshot.value).toEqual({ group: "fallback" })
    expect([...unreachableStates(toMachineGraph(machine!, undefined))]).toEqual(["history.group.default"])
  })
})

describe("simulate", () => {
  it("steps upload through a function transition without running actors", async () => {
    const [machine] = await load(example("upload"))
    let snapshot = start(machine!, { file: "a.pdf" })
    expect(view(snapshot, true).nextEvents.map((e) => e.label)).toEqual(["CONFIRM", "CLOSE", "after 60000ms"])

    ;[snapshot] = step(machine!, snapshot, { type: "CONFIRM" })
    const sending = view(snapshot, true)
    expect(sending.valueJson).toBe('"sending"')
    const done = JSON.parse(sending.nextEvents.find((e) => e.label === "done: store")!.eventJson)

    let handled: boolean
    ;[snapshot, handled] = step(machine!, snapshot, { ...done, output: "https://x" })
    expect(handled).toBe(true)
    expect(view(snapshot, handled)).toMatchObject({ valueJson: '"stored"', status: "done" })
    expect(JSON.parse(view(snapshot, handled).contextJson)).toEqual({ file: "a.pdf", url: "https://x", tries: 0 })
  })
})

describe("restore", () => {
  const COUNTER = `import { createMachine } from "xstate"
export const counter = createMachine({
  id: "counter",
  initial: "idle",
  context: { visits: 0 },
  states: {
    idle: { on: { GO: { target: "busy" } } },
    busy: {
      entry: ({ context }) => ({ context: { visits: context.visits + 1 } }),
      initial: "a",
      states: { a: { on: { NEXT: { target: "b" } } }, b: {}, hist: { type: "history", target: "a" } },
      on: { PAUSE: { target: "idle" } }
    }
  }
})`

  it("resumes a persisted snapshot as it was, without entering its states again", async () => {
    const [machine] = await load(COUNTER)
    let snapshot = start(machine!, {})
    for (const type of ["GO", "NEXT"]) [snapshot] = step(machine!, snapshot, { type })
    const persisted = JSON.parse(JSON.stringify(machine!.getPersistedSnapshot!(snapshot)))

    const resumed = restore(machine!, persisted)
    // busy's entry ran once, on GO; resuming doesn't run it again, as state="busy.b" would.
    expect(view(resumed, true)).toMatchObject({ valueJson: '{\n  "busy": "b"\n}', contextJson: '{\n  "visits": 1\n}' })
    expect(JSON.parse(view(start(machine!, {}, "busy.b", { visits: 1 }), true).contextJson)).toEqual({ visits: 2 })
  })

  it("says what doesn't fit", async () => {
    const [machine] = await load(COUNTER)
    expect(() => restore(machine!, { status: "active", value: "nowhere", context: {}, children: {} })).toThrow()
    expect(() => restore(machine!, { status: "sleeping" })).toThrow(/active, done, error or stopped/)
  })
})

describe("MachineJSON round trip", () => {
  const roundTrip = async (name: string) => {
    const [original] = await load(example(name))
    const json = JSON.stringify(machineToJSON(original!))
    const code = await Effect.runPromise(codeFromDefinition(json, `${name}.machine.json`))
    const [revived] = await load(code)
    return { original: original!, revived: revived! }
  }
  const edgeList = (machine: Parameters<typeof toMachineGraph>[0]) =>
    toMachineGraph(machine, "m").edges.map(
      (e) => `${e.source} -${e.label}${e.branch ?? ""}${e.inferred ? "?" : ""}-> ${e.target}`
    )

  it.each(["checkout", "upload", "player"])("%s: the revived machine draws the same graph", async (name) => {
    const { original, revived } = await roundTrip(name)
    expect(edgeList(revived)).toEqual(edgeList(original))
    expect(toMachineGraph(revived, "m").root).toEqual(toMachineGraph(original, "m").root)
  })

  it("checkout: the revived guard still runs (from @code text)", async () => {
    const { revived } = await roundTrip("checkout")
    let snapshot = start(revived, {})
    for (const type of ["ADD_ITEM", "CHECKOUT", "SUBMIT", "FAIL"]) [snapshot] = step(revived, snapshot, { type })
    expect(view(snapshot, true)).toMatchObject({ valueJson: '"payment"' })
    expect(JSON.parse(view(snapshot, true).contextJson)).toEqual({ items: 1, attempts: 1 })
  })

  it("upload: context from input and the invoke's done event work without the Effect service", async () => {
    const { revived } = await roundTrip("upload")
    let snapshot = start(revived, { file: "a.pdf" })
    ;[snapshot] = step(revived, snapshot, { type: "CONFIRM" })
    const done = JSON.parse(view(snapshot, true).nextEvents.find((e) => e.label === "done: store")!.eventJson)
    ;[snapshot] = step(revived, snapshot, { ...done, output: "https://x" })
    expect(JSON.parse(view(snapshot, true).contextJson)).toEqual({ file: "a.pdf", url: "https://x", tries: 0 })
  })

  it("a file that is not a JSON object is a DefinitionError", async () => {
    const exit = await Effect.runPromiseExit(codeFromDefinition("[1, 2]", "bad.json"))
    expect(JSON.stringify(exit)).toContain("DefinitionError")
  })
})

describe("taken transitions", () => {
  const taken = async (code: string, type: string) => {
    const [machine] = await load(`import { createMachine } from 'xstate'\n${code}`)
    const [, , trace] = step(machine!, start(machine!, {}), { type })
    const graph = toMachineGraph(machine!, undefined)
    const ids = takenEdges(graph, trace)
    return graph.edges.filter((e) => ids.includes(e.id)).map((e) => `${e.source} -> ${e.target}`)
  }

  it("includes eventless transitions taken after the event", async () => {
    expect(
      await taken(
        `createMachine({ id: 'm', initial: 'a', states: { a: { on: { GO: { target: 'b' } } }, b: { always: { target: 'c' } }, c: {} } })`,
        "GO"
      )
    ).toEqual(["m.a -> m.b", "m.b -> m.c"])
  })

  it("leaves out a parent's transition when a child handles the event", async () => {
    expect(
      await taken(
        `createMachine({ id: 'm', initial: 'p', states: { p: { on: { GO: {} }, initial: 'x', states: { x: { on: { GO: { target: 'y' } } }, y: {} } } } })`,
        "GO"
      )
    ).toEqual(["m.p.x -> m.p.y"])
  })

  it("finds a transition function's edge", async () => {
    expect(
      await taken(
        `createMachine({ id: 'm', initial: 'a', states: { a: { on: { GO: () => ({ target: 'b' }) } }, b: {} } })`,
        "GO"
      )
    ).toEqual(["m.a -> m.b"])
  })

  it("keeps a function's branch into a state an eventless transition then leaves", async () => {
    expect(
      await taken(
        `createMachine({ id: 'm', initial: 'a', context: { ok: true }, states: {
          a: { on: { GO: ({ context }) => context.ok ? { target: 'b' } : { target: 'd' } } },
          b: { always: { target: 'c' } }, c: {}, d: {} } })`,
        "GO"
      )
    ).toEqual(["m.a -> m.b", "m.b -> m.c"])
  })

  it("runs a transition function once per event, and the trace matches the snapshot", async () => {
    const [machine] = await load(`import { createMachine } from 'xstate'
      let calls = 0
      createMachine({ id: 'm', initial: 'a', states: {
        a: { on: { GO: () => (++calls === 1 ? { target: 'b' } : { target: 'c' }) } }, b: {}, c: {} } })`)
    const [next, , trace] = step(machine!, start(machine!, {}), { type: "GO" })
    expect(next.value).toBe("b")
    expect(trace).toEqual([{ transition: "m.a:0", targets: ["m.b"] }])
  })
})

describe("start", () => {
  const machine = () =>
    load(`import { createMachine } from 'xstate'
      createMachine({ id: 'm', initial: 'a', context: ({ input }) => ({ n: input?.n ?? 0, k: 1 }), states: {
        a: { on: { GO: { target: 'p' } } },
        p: { type: 'parallel', states: {
          x: { initial: 'x1', states: { x1: { on: { GO: { target: 'x2' } } }, x2: {} } },
          y: { initial: 'y1', states: { y1: {}, y2: {} } } } } } })`).then(([m]) => m!)

  it("opens at the initial state with the input", async () => {
    const snapshot = start(await machine(), { n: 5 })
    expect([snapshot.value, snapshot.context]).toEqual(["a", { n: 5, k: 1 }])
  })

  it("opens in a state named by path or full id, one per parallel region, with context laid over", async () => {
    const m = await machine()
    expect(start(m, {}, "p.x.x2 m.p.y.y2", { k: 9 })).toMatchObject({
      value: { p: { x: "x2", y: "y2" } },
      context: { n: 0, k: 9 }
    })
    // A compound state opens at its initial children, and events go on from there.
    const [next] = step(m, start(m, {}, "p"), { type: "GO" })
    expect(next.value).toEqual({ p: { x: "x2", y: "y1" } })
  })

  it("doesn't run the initial route when a state is named", async () => {
    const [m] = await load(`import { createMachine } from 'xstate'
      createMachine({ id: 'm', initial: 'a', context: ({ input }) => ({ n: input.n }), states: {
        a: { entry: ({ context }) => ({ context: { ...context, n: 7 } }), always: () => ({ target: 'b', context: { n: 99 } }) },
        b: {}, c: {} } })`)
    expect(start(m!, { n: 0 }, "c")).toMatchObject({ value: "c", context: { n: 0 } })
    expect(start(m!, { n: 0 }, "c", { k: 1 }).context).toEqual({ n: 0, k: 1 })
    // Without a state the machine starts as usual, route and all.
    expect(start(m!, { n: 0 }).context).toEqual({ n: 99 })
  })

  it("enters a named state as if it were initial: entry actions, eventless transitions and done events run", async () => {
    const [m] = await load(`import { createMachine } from 'xstate'
      createMachine({ id: 'm', initial: 'a', context: { n: 0 }, states: {
        a: {},
        p: { initial: 'a', onDone: { target: 'd' }, states: {
          a: {}, b: { entry: ({ context }) => ({ context: { n: context.n + 5 } }), always: { target: 'c' } }, c: { type: 'final' } } },
        d: {} } })`)
    expect(start(m!, {}, "p.b")).toMatchObject({ value: "d", context: { n: 5 } })
    // Context is laid over before the machine starts, so entry actions see it.
    expect(start(m!, {}, "p.b", { n: 10 }).context).toEqual({ n: 15 })
  })

  it("sends no event to open in a state, so wildcard handlers don't run", async () => {
    const [m] = await load(`import { createMachine } from 'xstate'
      createMachine({ id: 'm', initial: 'a', on: { '*': ({ event }) => ({ context: { n: event.payload.n } }) },
        states: { a: {}, b: {} } })`)
    expect(start(m!, {}, "b").value).toBe("b")
  })

  it("lays context over the initial state when no state is named", async () => {
    expect(start(await machine(), { n: 2 }, "", { k: 3 })).toMatchObject({ value: "a", context: { n: 2, k: 3 } })
  })

  it("names the machine's states when the state is unknown", async () => {
    const m = await machine()
    expect(() => start(m, {}, "nope")).toThrow(
      'No state "nope" in m. Its states: a, p, p.x, p.x.x1, p.x.x2, p.y, p.y.y1, p.y.y2'
    )
  })
})

describe("start keeps history", () => {
  it("restores a history state recorded while opening in a named state", async () => {
    const [m] = await load(`import { createMachine } from 'xstate'
      createMachine({ id: 'm', initial: 'p', context: { leave: true }, states: {
        p: { initial: 'a', states: {
          a: {}, b: { always: ({ context }) => (context.leave ? { target: '#m.q' } : undefined) }, h: { type: 'history', target: 'a' } } },
        q: { entry: () => ({ context: { leave: false } }), on: { BACK: { target: 'p.h' } } } } })`)
    for (const opened of [start(m!, {}, "p.b"), start(m!, {}, "p.b", { n: 1 })]) {
      expect(opened.value).toBe("q")
      expect(step(m!, opened, { type: "BACK" })[0].value).toEqual({ p: "b" })
    }
  })
})
