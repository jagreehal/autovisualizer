/** The machines the landing page shows, as data: what a page hands `<auto-visualizer>`. */
export const SIGNUP = {
  id: "signup",
  initial: "form",
  states: {
    form: { description: "An email and a password", on: { SUBMIT: { target: "creating" } } },
    creating: {
      invoke: [{ src: "createAccount", id: "createAccount" }],
      on: { CREATED: { target: "verifying" }, TAKEN: { target: "form" } }
    },
    verifying: {
      description: "A link is in their inbox",
      on: { OPEN_LINK: { target: "welcome" }, RESEND: { target: "verifying" }, EXPIRE: { target: "expired" } }
    },
    expired: { on: { RESEND: { target: "verifying" } } },
    welcome: { type: "final" }
  }
}

/** Signup as it was before a change: no way back from a link that ran out, and a lock since taken away. */
export const SIGNUP_BEFORE = {
  id: "signup",
  initial: "form",
  states: {
    form: { description: "An email and a password", on: { SUBMIT: { target: "creating" } } },
    creating: {
      invoke: [{ src: "createAccount", id: "createAccount" }],
      on: { CREATED: { target: "verifying" }, TAKEN: { target: "form" }, TOO_MANY: { target: "locked" } }
    },
    verifying: {
      description: "A link is in their inbox",
      on: { OPEN_LINK: { target: "welcome" }, RESEND: { target: "verifying" } }
    },
    locked: {},
    welcome: { type: "final" }
  }
}

export const SIGNUP_STORY = [
  { event: "SUBMIT", note: "The form is filled in, so the account is created." },
  { event: "CREATED", note: "The email was free. A link goes to their inbox." },
  { event: "EXPIRE", note: "They took too long, and the link ran out." },
  { event: "RESEND", note: "A new link, and no dead end." },
  { event: "OPEN_LINK", note: "Verified. The machine is done." }
]

export const PRESETS = ["pine", "ink", "paper", "blueprint", "contrast", "mono", "dusk", "ocean", "rose"] as const
