import { parseExpression } from "@babel/parser"

/** Where a node was and how it was written: what a formatter changes. */
const WRITTEN = new Set(["start", "end", "loc", "extra", "comments", "errors"])

/** What `code` parses to. Its blocks lose the empty statements a stray semicolon leaves. */
const meaning = (code: string) =>
  JSON.stringify(parseExpression(code, { attachComment: false }), (key, value) => {
    if (WRITTEN.has(key)) return undefined
    return Array.isArray(value) ? value.filter((item) => item?.type !== "EmptyStatement") : value
  })

/**
 * Code as it is compared: what it parses to, so comments, spacing, quotes and optional semicolons don't count and
 * everything else does. Code that can't be parsed is compared as it is written.
 */
export function essence(code: string): string {
  // A function written as a method, `guard() { … }`, is an expression only inside an object.
  for (const expression of [code, `({${code}})`]) {
    try {
      return meaning(expression)
    } catch {
      continue
    }
  }
  return code
}
