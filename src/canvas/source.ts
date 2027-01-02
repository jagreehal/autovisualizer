/** Where a state is written, as a link: the page's `source` template, filled in from the state's `meta.location`. */
import type { MachineGraph, SourceLocation, StateGraphNode } from "@/machine/graph"

export interface SourceLink {
  readonly href: string
  /** The file and line, as the chart shows them. */
  readonly label: string
}

/** A page on the web, or a file in the reader's own editor. Anything else, `javascript:` first, is no link. */
const OPENS = new Set(["http:", "https:", "vscode:", "vscode-insiders:", "cursor:"])
/** A path from the root of somebody's disk, not from the repository's. */
const ABSOLUTE = /^([\\/]|[a-z]:)/i

/** The location comes with the machine, which the page may not have written: it fills in the template and no more. */
export function sourceLink(template: string, at: SourceLocation, base: string): SourceLink | undefined {
  const parts = at.path.split(/[\\/]/).filter((part) => part !== "" && part !== ".")
  if (parts.length === 0 || parts.includes("..")) return undefined
  const values = { path: parts.map(encodeURIComponent).join("/"), line: String(at.line), column: String(at.column) }
  const filled = template.replaceAll(/\{(path|line|column)\}/g, (_, name: keyof typeof values) => values[name])
  if (!URL.canParse(filled, base)) return undefined
  const url = new URL(filled, base)
  if (!OPENS.has(url.protocol)) return undefined
  const absolute = ABSOLUTE.test(at.path)
  // No web page is at a folder on somebody's computer, and the link would publish the folder's name.
  if (absolute && url.protocol.startsWith("http")) return undefined
  return { href: url.href, label: `${absolute ? parts.at(-1) : parts.join("/")}:${at.line}` }
}

/** The link for each state that says where it is written, by state id. */
export function sourceLinks(graph: MachineGraph, template: string, base: string): ReadonlyMap<string, SourceLink> {
  const links = new Map<string, SourceLink>()
  const visit = (state: StateGraphNode) => {
    const link = state.location === undefined ? undefined : sourceLink(template, state.location, base)
    if (link !== undefined) links.set(state.id, link)
    state.children.forEach(visit)
  }
  visit(graph.root)
  return links
}
