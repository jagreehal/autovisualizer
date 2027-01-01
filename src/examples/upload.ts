import { createEffectActor, createEffectLogic, send, setupEffect, waitFor } from "@xstate/effect"
import { Context, Effect, Schema } from "effect"

// An invoked actor, a timeout, and a retry that gives up: the store is an Effect service, so the machine
// never knows where the file goes.
export class Storage extends Context.Service<
  Storage,
  { readonly put: (file: string) => Effect.Effect<string, Error> }
>()("@app/Storage") {}

const store = createEffectLogic({
  schemas: { input: Schema.Struct({ file: Schema.String }) },
  effect: ({ input }) => Storage.use((storage) => storage.put(input.file))
})

export const uploadMachine = setupEffect({
  schemas: { input: Schema.Struct({ file: Schema.String }) },
  actors: { store }
}).createMachine({
  context: ({ input }) => ({ file: input.file, url: "", tries: 0 }),
  initial: "choosing",
  states: {
    choosing: {
      description: "Nothing is sent until the reader confirms the file.",
      after: { 60000: { target: "abandoned" } },
      on: { CONFIRM: { target: "sending" }, CLOSE: { target: "abandoned" } }
    },
    sending: {
      invoke: {
        src: "store",
        input: ({ context }) => ({ file: context.file }),
        onDone: ({ context, event }) => ({ target: "stored", context: { ...context, url: event.output } }),
        onError: ({ context }) => {
          if (context.tries >= 2) return { target: "gaveUp" }
          return { target: "waiting", context: { ...context, tries: context.tries + 1 } }
        }
      },
      on: { PAUSE: { target: "paused" } }
    },
    // Back off, then try again.
    waiting: { after: { 2000: { target: "sending" } } },
    paused: { on: { RESUME: { target: "sending" }, CLOSE: { target: "abandoned" } } },
    stored: { type: "final" },
    abandoned: { type: "final" },
    gaveUp: { type: "final", tags: ["error"] }
  }
})

export const program = Effect.gen(function*() {
  const actor = yield* createEffectActor(uploadMachine, { input: { file: "notes.pdf" } })
  yield* send(actor, { type: "CONFIRM" })
  const snapshot = yield* waitFor(actor, (state) => state.matches("stored"), { timeout: "5 seconds" })
  return snapshot.context.url
})

export const result = await Effect.runPromise(
  program.pipe(
    Effect.scoped,
    // Swap this for your own storage.
    Effect.provideService(Storage, { put: (file) => Effect.succeed(`https://files.example/${file}`) })
  )
)
console.log(result) // 'https://files.example/notes.pdf'
