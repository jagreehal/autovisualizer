/** A walkthrough played from the start, as the frames of an animated SVG. */
import { Effect } from "effect"

import { eventOf, notAccepted } from "./steps"

import type { WalkthroughStep } from "./Statechart"
import type { MachineWorker } from "@/machine/client"
import type { SimView } from "@/machine/simulate"

type Worker = MachineWorker["Service"]

/** Where `start`, then the `opening` events, then each step of `walkthrough` leave the machine. Fails on an event it doesn't accept. */
export const viewsOf = (
  worker: Worker,
  start: ReturnType<Worker["start"]>,
  opening: ReadonlyArray<{ readonly type: string }>,
  walkthrough: ReadonlyArray<WalkthroughStep>
) =>
  Effect.gen(function* () {
    let { view } = yield* start
    const send = (event: { readonly type: string }) =>
      worker
        .send(JSON.stringify(event))
        .pipe(
          Effect.flatMap(({ view: next }) =>
            next.handled ? Effect.succeed(next) : Effect.fail(new Error(notAccepted(event.type, view)))
          )
        )
    for (const event of opening) view = yield* send(event)
    const shown = [view]
    for (const walk of walkthrough) {
      view = yield* send(eventOf(walk))
      shown.push(view)
    }
    return shown
  })

/** Each view with its step's event and note as the caption. */
export function framesOf(views: ReadonlyArray<SimView>, walkthrough: ReadonlyArray<WalkthroughStep>) {
  const captions = ["start", ...walkthrough.map((walk) => `${eventOf(walk).type}${walk.note ? `: ${walk.note}` : ""}`)]
  return views.map((view, i) => ({ active: view.active, caption: captions[i] ?? "" }))
}
