import { Effect } from "effect"

import { codeFromDefinition } from "@/machine/definition"

import type { JsonObject } from "./Statechart"

/** The text the engine loads: the `code`, the `definition`, or what is at `src`. */
export async function sourceFrom(
  code: string | undefined,
  definition: JsonObject | undefined,
  inPage: boolean,
  src: string | undefined
): Promise<string> {
  if (code !== undefined) return code
  // The page's engine loads the definition itself; the worker gets it as code, like an imported .json file.
  if (definition !== undefined)
    return inPage
      ? JSON.stringify(definition)
      : Effect.runPromise(codeFromDefinition(JSON.stringify(definition), "definition.json"))
  if (src === undefined) throw new Error("Set the code, definition or src attribute.")
  const url = new URL(src, location.href)
  const response = await fetch(url)
  if (!response.ok) throw new Error(`${src}: ${response.status} ${response.statusText}`)
  const text = await response.text()
  if (!url.pathname.endsWith(".json")) return text
  return Effect.runPromise(codeFromDefinition(text, url.pathname.split("/").pop() ?? "machine.json"))
}
