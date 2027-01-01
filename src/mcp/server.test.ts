import { describe, expect, it } from "vitest"

import { ChartInput, ChartOutput, contract } from "./chart"

describe("the chart tool's contract", () => {
  it("describes its input as JSON Schema and validates it", async () => {
    const standard = contract(ChartInput)["~standard"]
    const schema = standard.jsonSchema.input({ target: "draft-2020-12" })
    expect(schema).toMatchObject({ type: "object", required: ["definition"] })
    expect(await standard.validate({ definition: { id: "light" }, state: "on" })).toMatchObject({
      value: { definition: { id: "light" }, state: "on" }
    })
    expect(await standard.validate({ state: "on" })).toHaveProperty("issues")
  })

  it("takes a result without the optional parts", async () => {
    const result = { definition: {}, description: "", id: "light", states: 2, transitions: 2, unreachable: [] }
    expect(await contract(ChartOutput)["~standard"].validate(result)).not.toHaveProperty("issues")
  })
})
