/**
 * The engine on the page, for MachineJSON definitions. A definition is data: it is revived with stand-ins and stepped
 * with xstate's pure transitions, so nothing runs that needs a worker's isolation. That lets a chart draw where
 * workers can't start: a page opened from disk, a sandboxed iframe. Loaded on first use, so charts written as code
 * never download it. A definition that carries `@code`/`@expr` goes to the worker instead (see carriesCode).
 */
import { Effect, Schema } from "effect"
import { machineFromJSON } from "xstate"

import { engineFor } from "./engine"
import { toMachineGraph } from "./graph"
import { carriesCode } from "./json"
import { standInSources } from "./stand-ins"
import { errorMessage } from "../lib/text"

import type { Json } from "./json"
import type { MachineSources } from "./stand-ins"

class DefinitionError extends Schema.TaggedError<DefinitionError>()("DefinitionError", {
  message: Schema.String
}) {}

const parse = Schema.decodeUnknownEffect(Schema.fromJsonString(Schema.Record(Schema.String, Schema.Json)))

const read = (text: string) =>
  parse(text).pipe(
    Effect.mapError((error) => new DefinitionError({ message: `The definition isn't a JSON object: ${error.message}` }))
  )

const revive = (json: Record<string, Json>, evaluators?: MachineSources["evaluators"]) =>
  Effect.try({
    try: () => machineFromJSON(json, { ...standInSources(json, undefined), ...(evaluators && { evaluators }) }),
    catch: (cause) => new DefinitionError({ message: errorMessage(cause) })
  })

const loadDefinition = (text: string) =>
  read(text).pipe(
    Effect.filterOrFail(
      (json) => !carriesCode(json),
      () => new DefinitionError({ message: "This definition carries code (@code or @expr): it runs in the worker." })
    ),
    Effect.flatMap((json) => revive(json)),
    Effect.map((machine) => ({ machines: [{ machine, name: undefined }] }))
  )

const never = () => undefined

/** A definition to draw and never step: the code in it is read as text, for its targets and conditions, and not run. */
export const drawDefinition = (text: string) =>
  read(text).pipe(
    Effect.flatMap((json) => revive(json, { ts: never, js: never })),
    Effect.map((machine) => toMachineGraph(machine, undefined))
  )

/** A fresh engine: each chart holds its own simulation. */
export const pageEngine = () => engineFor(loadDefinition)
