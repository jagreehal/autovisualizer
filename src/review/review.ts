/**
 * Pull-request review of the XState machines a change touched: every machine in every
 * changed file is evaluated at the base and head refs, its states and transitions are
 * diffed, and the result renders as one markdown comment with a Mermaid statechart per
 * changed machine, the changes highlighted.
 *
 * The code runs in Node, as the repository's own tests do. Imports other than xstate,
 * @xstate/effect and effect get stand-ins, so a machine file can import its own helpers.
 */
import { basename } from "node:path"

import { Effect } from "effect"

import { codeFromDefinition } from "../machine/definition"
import { evaluate } from "../machine/evaluate"
import { toMachineGraph } from "../machine/graph"
import { riskOf } from "./report"
import { changedFiles, forkPoint, sourceAt } from "./git"
import { diffMachines } from "./compare"

import type { ReviewFile, ReviewReport } from "./report"
import type { ReviewOptions } from "./git"

/** Cheap pre-filters: only files that could build or hold a machine get evaluated. */
const MAKES_MACHINE = /\b(createMachine|machineFromJSON)\b/
const MACHINE_JSON = /"states"\s*:\s*\{/

/**
 * A file's machines as code to evaluate, or `undefined` when it holds none. A MachineJSON
 * file (what `machineToJSON` writes, or a hand-written definition) becomes
 * a `machineFromJSON` call, the same as opening it in the app.
 */
export const machineCode = (path: string, text: string | undefined) =>
  text === undefined
    ? Effect.succeed(undefined)
    : path.endsWith(".json")
      ? MACHINE_JSON.test(text)
        ? codeFromDefinition(text, basename(path))
        : Effect.succeed(undefined)
      : Effect.succeed(MAKES_MACHINE.test(text) ? text : undefined)

const graphsOf = (source: string | undefined) =>
  source === undefined
    ? Effect.succeed({ graphs: [], refused: undefined })
    : evaluate(source, { standIns: true }).pipe(
        Effect.map(({ machines, refused }) => ({
          graphs: machines.map(({ machine, name }) => toMachineGraph(machine, name)),
          refused
        })),
        // Mentions createMachine without calling it (a re-export, a comment): nothing to review.
        Effect.catchTag("NoMachineError", () => Effect.succeed({ graphs: [], refused: undefined }))
      )

/** One file's machines, diffed: the git-free core of the review. */
export const reviewSources = (before: string | undefined, after: string | undefined) =>
  Effect.all([graphsOf(before), graphsOf(after)]).pipe(
    // Other top-level code may fail with stand-ins for its imports. A machine that can't be built is the file's own.
    // The file stops there, so a machine missing from it may only not have been reached: that isn't a removal.
    // Nor, when it was the earlier version that stopped, is one found now an addition.
    Effect.map(([b, a]) => ({
      machines: diffMachines(b.graphs, a.graphs).filter(
        ({ kind }) => !(a.refused && kind === "removed") && !(b.refused && kind === "added")
      ),
      error: a.refused ?? (b.refused && `Before this change: ${b.refused}`)
    })),
    Effect.catch((e) => Effect.succeed({ machines: [], error: e.message }))
  )

export async function buildReview(options: ReviewOptions): Promise<ReviewReport> {
  const cwd = options.cwd ?? process.cwd()
  const files: Array<ReviewFile> = []
  const base = forkPoint(options, cwd)
  for (const file of changedFiles(options, base, cwd)) {
    const before = file.status === "added" ? undefined : sourceAt(base, file.previousPath ?? file.path, cwd)
    const after = file.status === "removed" ? undefined : sourceAt(options.head, file.path, cwd)
    const { machines, error } = await Effect.runPromise(
      Effect.all([machineCode(file.previousPath ?? file.path, before), machineCode(file.path, after)]).pipe(
        Effect.flatMap(([b, a]) =>
          b === undefined && a === undefined ? Effect.succeed({ machines: [], error: undefined }) : reviewSources(b, a)
        ),
        Effect.catch((e) => Effect.succeed({ machines: [], error: e.message }))
      )
    )
    if (machines.length > 0 || error) files.push({ ...file, machines, error })
  }
  return { base: options.base, head: options.head ?? "working tree", files, risk: riskOf(files) }
}
