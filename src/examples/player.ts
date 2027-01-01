import { createEffectActor } from "@xstate/effect"
import { Effect } from "effect"
import { createMachine } from "xstate"

// Two things true at once: what the player is doing, and whether you can hear it. Each region steps on its own.
const playerMachine = createMachine({
  id: "player",
  type: "parallel",
  states: {
    playback: {
      initial: "stopped",
      states: {
        stopped: { on: { PLAY: { target: "playing" } } },
        playing: { on: { PAUSE: { target: "held" }, STOP: { target: "stopped" } } },
        held: { on: { PLAY: { target: "playing" }, STOP: { target: "stopped" } } }
      }
    },
    sound: {
      initial: "audible",
      states: {
        audible: { on: { MUTE: { target: "muted" } } },
        muted: { on: { UNMUTE: { target: "audible" } } }
      }
    }
  }
})

export const result = await Effect.runPromise(
  Effect.scoped(
    Effect.gen(function*() {
      const actor = yield* createEffectActor(playerMachine)
      actor.send({ type: "PLAY" })
      actor.send({ type: "MUTE" })
      return actor.getSnapshot().value
    })
  )
)
console.log(result) // { playback: 'playing', sound: 'muted' }
