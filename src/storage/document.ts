/**
 * Where the work lives: the URL hash (share links), localStorage (autosave) and files on disk.
 * There is no server and no account: a link carries everything it shows.
 */
import { Schema } from "effect"
import { compressToEncodedURIComponent, decompressFromEncodedURIComponent } from "lz-string"

import { Preset } from "../mcp/chart"

const AUTOSAVE_KEY = "autovisualizer:code"
/** Code alone: what links were before they carried a session, and what the review action still writes. */
const CODE_PREFIX = "#code="
/** A session. The number is the encoding's version: a new encoding takes a new prefix, and old links keep opening. */
const SESSION_PREFIX = "#s1="
/** Chat and mail apps cut or refuse long links, each at its own length. Past this, say so when sharing. */
export const LONG_LINK = 8000

/** What a link reopens: the code, and where its author had got to. */
export const Session = Schema.Struct({
  code: Schema.String,
  /** The machine being looked at, by id, when the code creates several. */
  machine: Schema.optionalKey(Schema.String),
  /** The machine before a change, as MachineJSON: the chart shows what changed since. */
  base: Schema.optionalKey(Schema.Record(Schema.String, Schema.Json)),
  /** The input the machine was started with. */
  input: Schema.optionalKey(Schema.Record(Schema.String, Schema.Json)),
  /** The events sent since, in order, each as JSON text. */
  events: Schema.optionalKey(Schema.Array(Schema.String)),
  /** The look its author chose. */
  preset: Schema.optionalKey(Preset)
})
export type Session = typeof Session.Type

const decodeSession = Schema.decodeUnknownSync(Schema.fromJsonString(Session))

export interface InitialDocument {
  readonly session: Session
  /** True when the code came from a link and isn't what this browser last had: it waits for the user. */
  readonly fromLink: boolean
  /** True when the address had a link that couldn't be read. */
  readonly broken: boolean
}

function linked(hash: string): Session | "broken" | undefined {
  const prefix = [SESSION_PREFIX, CODE_PREFIX].find((candidate) => hash.startsWith(candidate))
  if (prefix === undefined) return undefined
  try {
    const text = decompressFromEncodedURIComponent(hash.slice(prefix.length))
    if (!text) return "broken"
    return prefix === CODE_PREFIX ? { code: text } : decodeSession(text)
  } catch {
    return "broken"
  }
}

/** A share link first, then the last autosave, then `fallback`. */
export function initialDocument(fallback: string): InitialDocument {
  const saved = localStorage.getItem(AUTOSAVE_KEY)
  const shared = linked(location.hash)
  if (shared === undefined || shared === "broken")
    return { session: { code: saved || fallback }, fromLink: false, broken: shared === "broken" }
  // A link to what this browser already has is the reader's own: their link, opened in another tab.
  return { session: shared, fromLink: shared.code !== saved, broken: false }
}

export function autosave(code: string) {
  localStorage.setItem(AUTOSAVE_KEY, code)
}

/**
 * Once a link's code has been run it is this browser's, autosaved like any other. Take the link out of the address,
 * so a reload opens what was last here and not what the link first held.
 */
export function forgetLink() {
  if (linked(location.hash) === undefined) return
  history.replaceState(null, "", location.pathname + location.search)
}

/** `session` as a URL hash. */
export const sessionHash = (session: Session) =>
  `${SESSION_PREFIX}${compressToEncodedURIComponent(JSON.stringify(session))}`

/** The link that reopens `session`. The address bar is left alone: a link is something to send, not where you are. */
export function shareLink(session: Session): string {
  const url = new URL(location.href)
  url.hash = sessionHash(session)
  return url.toString()
}

const FILE_TYPES = {
  ts: { mime: "text/typescript", description: "TypeScript", extension: ".ts" },
  json: { mime: "application/json", description: "XState MachineJSON", extension: ".json" },
  svg: { mime: "image/svg+xml", description: "SVG image", extension: ".svg" }
} as const

/** Save with the File System Access API where the browser has it, otherwise download. */
export async function saveFile(text: string, name: string, kind: keyof typeof FILE_TYPES) {
  const type = FILE_TYPES[kind]
  const blob = new Blob([text], { type: type.mime })
  if (window.showSaveFilePicker) {
    const handle = await window.showSaveFilePicker({
      suggestedName: name,
      types: [{ description: type.description, accept: { [type.mime]: [type.extension] } }]
    })
    const writable = await handle.createWritable()
    await writable.write(blob)
    await writable.close()
    return
  }
  const link = document.createElement("a")
  link.href = URL.createObjectURL(blob)
  link.download = name
  link.click()
  URL.revokeObjectURL(link.href)
}
