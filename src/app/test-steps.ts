/** The events sent in the simulation, as a test to paste beside the machine: each event, then where it must leave it. */

export interface TestStep {
  /** The event sent, as JSON text; absent for the start. */
  readonly eventJson?: string | undefined
  /** The machine's state value after it, as JSON text. */
  readonly valueJson: string
}

const oneLine = (json: string) => JSON.stringify(JSON.parse(json))

export function testSteps(machineId: string, inputJson: string, steps: ReadonlyArray<TestStep>): string {
  const [first, ...rest] = steps
  if (first === undefined) return ""
  const sent = rest.flatMap((step) => (step.eventJson === undefined ? [] : [step.eventJson]))
  const types = sent.map((eventJson) => String(JSON.parse(eventJson).type))
  const input = oneLine(inputJson) === "{}" ? "" : `, { input: ${oneLine(inputJson)} }`
  const name = machineId.replaceAll(/[^\w$]/g, "_").replace(/^(?=\d)/, "_")
  return [
    `import { expect, test } from "vitest"`,
    `import { createActor } from "xstate"`,
    ``,
    `// Point this at the file that exports the ${machineId} machine.`,
    `import { ${name} } from "./${machineId}"`,
    ``,
    `test(${JSON.stringify(`${machineId}: ${types.length === 0 ? "starts" : types.join(", ")}`)}, () => {`,
    `  const actor = createActor(${name}${input}).start()`,
    `  expect(actor.getSnapshot().value).toEqual(${oneLine(first.valueJson)})`,
    ...rest.flatMap((step) =>
      step.eventJson === undefined
        ? []
        : [
            ``,
            `  actor.send(${oneLine(step.eventJson)})`,
            `  expect(actor.getSnapshot().value).toEqual(${oneLine(step.valueJson)})`
          ]
    ),
    `})`,
    ``
  ].join("\n")
}
