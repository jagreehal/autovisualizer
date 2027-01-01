import { describe, expect, it } from "vitest"

import { actionNames, guardAt } from "./code"

const guard = (code: string, target: string) => guardAt(code, code.indexOf(`target: "${target}"`))

describe("guardAt", () => {
  it("reads the condition of the if around a target, and else for what is left", () => {
    const code = `({ context }) => {
      if (context.attempts >= 2) return { target: "declined" }
      return { target: "payment" }
    }`
    expect(guard(code, "declined")).toBe("context.attempts >= 2")
    expect(guard(code, "payment")).toBe("else")
  })

  it("reads blocks, else branches and conditions with calls and strings in them", () => {
    const code = `({ context, event }) => {
      if (isReady(context) && event.kind === ")") {
        enq(() => notify())
        return { target: "a" }
      } else if (context.n > 1) { return { target: "b" } }
      else { return { target: "c" } }
    }`
    expect(guard(code, "a")).toBe('isReady(context) && event.kind === ")"')
    expect(guard(code, "b")).toBe("context.n > 1")
    expect(guard(code, "c")).toBe("else")
  })

  it("does not treat a return after a conditional action as an else branch", () => {
    const code = `({ context }, enq) => {
      if (context.debug) enq(log)
      return { target: "a" }
    }`
    expect(guard(code, "a")).toBeUndefined()
  })

  it("reads a ternary", () => {
    const code = `({ context }) => context.n > 5 ? { target: "c" } : { target: "d" }`
    expect(guard(code, "c")).toBe("context.n > 5")
    expect(guard(code, "d")).toBe("else")
  })

  it("reads every condition around a target, outermost first", () => {
    const code = `({ event }) => {
      if (event.isOwner || event.isStaff) {
        if (event.pinIsValid) return { target: "open" }
        else return { target: "locked" }
      }
      if (event.late) return event.paid ? { target: "late" } : { target: "unpaid" }
    }`
    expect(guard(code, "open")).toBe("(event.isOwner || event.isStaff) && event.pinIsValid")
    expect(guard(code, "locked")).toBe("(event.isOwner || event.isStaff) && else")
    expect(guard(code, "late")).toBe("event.late && event.paid")
    expect(guard(code, "unpaid")).toBe("event.late && else")
  })

  it("reads a return that a formatter spread over several lines", () => {
    const code = `({ context }) => {
      if (context.attempts >= 2)
        return {
          target: "declined",
          context: { attempts: 0 }
        };
      return {
        target: "payment"
      };
    }`
    expect(guard(code, "declined")).toBe("context.attempts >= 2")
    expect(guard(code, "payment")).toBe("else")
  })

  it("reads a ternary broken over several lines, inside an if", () => {
    const code = `({ event }) => {
      if (event.late)
        return event.paid
          ? { target: "late" }
          : { target: "unpaid" };
      return { target: "open" };
    }`
    expect(guard(code, "late")).toBe("event.late && event.paid")
    expect(guard(code, "unpaid")).toBe("event.late && else")
    expect(guard(code, "open")).toBe("else")
  })

  it("finds nothing for a target under no condition", () => {
    expect(guard(`() => ({ target: "a" })`, "a")).toBeUndefined()
  })
})

describe("actionNames", () => {
  it("names a named function, and what an anonymous one enqueues", () => {
    expect(actionNames("function logEntry() {}")).toEqual(["logEntry"])
    expect(actionNames(`(_, enq) => { enq(() => track("left")); enq(save); enq.emit({ type: "x" }) }`)).toEqual([
      "track",
      "save",
      "emit"
    ])
    expect(actionNames(`({ context }) => { console.log("hi") }`)).toEqual([])
  })
})
