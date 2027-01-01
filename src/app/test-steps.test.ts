import { describe, expect, it } from "vitest"

import { testSteps } from "./test-steps"

describe("testSteps", () => {
  it("writes each event sent and the state it must leave the machine in", () => {
    const code = testSteps("check-out", '{ "user": "ada" }', [
      { valueJson: '"idle"' },
      { eventJson: '{"type":"ADD_ITEM"}', valueJson: '"cart"' },
      { eventJson: '{"type":"PAY","card":"4242"}', valueJson: '{\n  "payment": "pending"\n}' }
    ])
    expect(code).toContain('import { check_out } from "./check-out"')
    expect(code).toContain('test("check-out: ADD_ITEM, PAY", () => {')
    expect(code).toContain('const actor = createActor(check_out, { input: {"user":"ada"} }).start()')
    expect(code).toContain('expect(actor.getSnapshot().value).toEqual("idle")')
    expect(code).toContain(
      'actor.send({"type":"PAY","card":"4242"})\n  expect(actor.getSnapshot().value).toEqual({"payment":"pending"})'
    )
  })

  it("has nothing to write before the machine has started", () => {
    expect(testSteps("x", "{}", [])).toBe("")
  })
})
