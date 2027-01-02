import { describe, expect, it } from "vitest"

import { essence } from "./essence"

describe("essence", () => {
  it("is the same however the code is formatted, and not when what it does differs", () => {
    const code = `({ context }) => { // once
      if (context.kind === "a  b") return { target: "x", context: { ...context, n: 1 } }
      return { target: "y" } }`
    const formatted = `({ context }) => {
      if (context.kind === 'a  b')
        return {
          target: 'x',
          context: { ...context, n: 1, },
        };
      return { target: 'y' };
    }`
    expect(essence(formatted)).toBe(essence(code))
    expect(essence(code.replace("a  b", "a b"))).not.toBe(essence(code))
    expect(essence(code.replace("n: 1", "n: 2"))).not.toBe(essence(code))
    expect(essence("/[a, ]/.test(x)")).not.toBe(essence("/[a,]/.test(x)"))
    expect(essence("a / b // c / d")).toBe(essence("a/b"))
  })

  it.each([
    ["left + ++right", "left++ + right"],
    ["a - -b", "a-- - b"],
    ["() => { a; ++b }", "() => { a++; b }"],
    ["() => { return; x }", "() => { return x }"],
    ["() => { return\nx }", "() => { return x }"],
    ["() => { if (a); b() }", "() => { if (a) b() }"],
    ["() => { for (a; b; ) c() }", "() => { for (a; ; b) c() }"],
    ["() => { a\n(b) }", "() => { a; (b) }"],
    ["[1, ,]", "[1,]"],
    ["(a + b) * c", "a + b * c"],
    ["guard() { return a + ++b }", "guard() { return a++ + b }"],
    ["not ( code", "not (code"]
  ])("tells %j from %j", (one, other) => {
    expect(essence(one)).not.toBe(essence(other))
  })

  it.each([
    ["() => { a; b }", "() => {\n  a\n  b;;\n}"],
    ["() => { if (a) b() }", "() => {\n  if (a)\n    b();\n}"],
    ["guard({ context }) { return context.ok }", "guard({ context }) {\n  return (context.ok); // ready\n}"],
    ["a + b", "a +\n  b"]
  ])("reads %j and %j as the same", (one, other) => {
    expect(essence(one)).toBe(essence(other))
  })
})
