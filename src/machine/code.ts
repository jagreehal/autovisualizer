/**
 * What can be read from the source text of a machine's functions: the names of the actions one runs, and the
 * condition a transition's target sits under. XState keeps these as `@code` text, and reading it is a best effort:
 * nothing here parses JavaScript, so what can't be read is left out rather than guessed.
 */

const QUOTES = new Set(['"', "'", "`"])

/** The index of the bracket that closes the one at `open`, past any strings on the way. */
function closing(code: string, open: number): number | undefined {
  const opener = code[open]
  const closer = opener === "(" ? ")" : "}"
  let depth = 0
  let quote: string | undefined
  for (let at = open; at < code.length; at += 1) {
    const char = code[at] ?? ""
    if (quote !== undefined) {
      if (char === "\\") at += 1
      else if (char === quote) quote = undefined
    } else if (QUOTES.has(char)) quote = char
    else if (char === opener) depth += 1
    else if (char === closer) {
      depth -= 1
      if (depth === 0) return at
    }
  }
  return undefined
}

/** Where the statement starting at or after `from` ends: its closing brace, or the end of a line outside any bracket. */
function statementEnd(code: string, from: number): number {
  const start = from + (code.slice(from).match(/^\s*/)?.[0].length ?? 0)
  if (code[start] === "{") return (closing(code, start) ?? code.length - 1) + 1
  let depth = 0
  let quote: string | undefined
  for (let at = start; at < code.length; at += 1) {
    const char = code[at] ?? ""
    if (quote !== undefined) {
      if (char === "\\") at += 1
      else if (char === quote) quote = undefined
    } else if (QUOTES.has(char)) quote = char
    else if ("({[".includes(char)) depth += 1
    else if (")}]".includes(char)) {
      // The end of the block the statement is in.
      if (depth === 0) return at
      depth -= 1
    } else if (depth === 0 && (char === ";" || (char === "\n" && !/^\s*[?:.&|]/.test(code.slice(at))))) return at + 1
  }
  return code.length
}

/** On one line. Other spaces stay: in a string or a regular expression they are what is compared with. */
export const tidy = (condition: string) =>
  condition
    .replace(/(["'`])(?:\\.|(?!\1)[^\\])*\1|\s*\n\s*/g, (found, quote) => (quote === undefined ? " " : found))
    .trim()

const negated = (condition: string) =>
  /^![\w$.]+(?:\([^()]*\))?$/.test(condition)
    ? condition.slice(1)
    : /^[\w$.]+$/.test(condition)
      ? `!${condition}`
      : `!(${condition})`

/** Whether a branch only leaves: `if (!ready) return`. One that goes somewhere, or decides again, does more. */
function onlyLeaves(body: string): boolean {
  if (/\btarget\b|\bif\s*\(/.test(body)) return false
  let own = body.trim().replace(/^\{([\s\S]*)\}$/, "$1")
  for (let before = ""; before !== own;) {
    before = own
    own = own.replace(/\{[^{}]*\}/g, "")
  }
  return /\b(?:return|throw)\b/.test(own)
}

/** The conditions the code at `at` runs under, outermost first: each `if`'s, a ternary's, or `else` for what's left. */
export function guardAt(code: string, at: number): string | undefined {
  const conditions: Array<string> = []
  let within = false
  let afterGuard = false
  let past = 0
  for (const match of code.matchAll(/\bif\s*\(/g)) {
    // Inside a branch that is already behind.
    if (match.index < past) continue
    const open = match.index + match[0].length - 1
    if (open > at) break
    const close = closing(code, open)
    if (close === undefined) continue
    const condition = tidy(code.slice(open + 1, close))
    const end = statementEnd(code, close + 1)
    if (at > close && at < end) {
      conditions.push(condition)
      within = true
      continue
    }
    if (end > at) continue
    past = end
    const otherwise = code.slice(end).match(/^\s*else\b(?!\s*if\b)/)
    if (otherwise !== null) {
      const last = statementEnd(code, end + otherwise[0].length)
      if (at < last) {
        conditions.push("else")
        within = true
        continue
      }
      past = last
    }
    const body = code.slice(close + 1, end)
    if (onlyLeaves(body)) conditions.push(negated(condition))
    // Only a branch that leaves makes what follows it the rest: `if (debug) enq(log)` carries on.
    else if (/\b(?:return|throw)\b/.test(body)) afterGuard = true
  }
  const before = code.slice(0, at)
  const ternary = before.match(/(?:=>|\breturn\b)\s*\(?\s*([^?;{}]+?)\s*\?\s*\(?\s*\{\s*$/)
  if (ternary?.[1] !== undefined) conditions.push(tidy(ternary[1]))
  else if (/\?[^;?]*:\s*\(?\s*\{\s*$/.test(before) || (afterGuard && !within)) conditions.push("else")
  if (conditions.length < 2) return conditions[0]
  return conditions.map((condition) => (condition.includes("||") ? `(${condition})` : condition)).join(" && ")
}

const NAMED_FUNCTION = /^\s*(?:async\s+)?function\s*\*?\s*([A-Za-z_$][\w$]*)/
const ENQUEUED = /\benq(?:ueue)?\s*(?:\.\s*([A-Za-z_$][\w$]*)\s*\(|\(\s*(?:\([^)]*\)\s*=>\s*)?([A-Za-z_$][\w$.]*))/g

/** The names of what a piece of action code runs: the function's own name, or each thing it enqueues. */
export function actionNames(code: string): Array<string> {
  // Only a name: an action imported from a file that isn't here (see standInFor).
  if (/^[A-Za-z_$][\w$]*$/.test(code)) return [code]
  const named = code.match(NAMED_FUNCTION)?.[1]
  if (named !== undefined) return [named]
  return [...code.matchAll(ENQUEUED)].flatMap((match) => {
    const name = match[1] ?? match[2]
    return name === undefined ? [] : [name]
  })
}
