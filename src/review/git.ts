/** The files a change touched, and their text on each side of it. */
import { execFileSync } from "node:child_process"
import { readFileSync } from "node:fs"

import type { ReviewFile } from "./report"

export interface ReviewOptions {
  readonly base: string
  /** Omitted: the working tree. */
  readonly head?: string | undefined
  readonly paths?: ReadonlyArray<string> | undefined
  readonly cwd?: string | undefined
}

const git = (args: ReadonlyArray<string>, cwd: string) =>
  execFileSync("git", args, { cwd, encoding: "utf-8", stdio: ["pipe", "pipe", "pipe"] })

const isReviewable = (path: string) =>
  /\.([cm]?[jt]sx?|json)$/.test(path) && !/\.d\.[cm]?ts$/.test(path) && !path.includes("node_modules/")

/**
 * Where the change left `base`: their merge base. Commits that landed on `base` since then aren't part of the
 * change, so diffing against the base tip would show them reversed.
 */
export function forkPoint(options: ReviewOptions, cwd: string) {
  for (const ref of [options.base, options.head]) {
    if (ref === undefined) continue
    try {
      git(["rev-parse", "--verify", "--quiet", `${ref}^{commit}`], cwd)
    } catch {
      throw new Error(`Cannot resolve '${ref}'. Fetch it first: git fetch origin ${ref.replace(/^origin\//, "")}`)
    }
  }
  try {
    return git(["merge-base", options.base, options.head ?? "HEAD"], cwd).trim()
  } catch {
    throw new Error(
      `'${options.base}' and '${options.head ?? "HEAD"}' share no commit in this clone. Fetch more history: git fetch --deepen=100 origin`
    )
  }
}

export function changedFiles(options: ReviewOptions, base: string, cwd: string) {
  const pathspecs = options.paths?.length ? ["--", ...options.paths] : []
  const range = options.head ? [base, options.head] : [base]
  const files: Array<Omit<ReviewFile, "machines">> = []
  // `-z`: git quotes a name with an accent in it otherwise. Each status is followed by its path, or its two paths.
  const listed = git(["diff", "--name-status", "-z", "--find-renames", ...range, ...pathspecs], cwd).split("\0")
  while (listed.length > 1) {
    const s = listed.shift()?.[0]
    const first = listed.shift()
    const path = s === "R" || s === "C" ? listed.shift() : first
    if (!path || !isReviewable(path)) continue
    files.push({
      path,
      status: s === "A" || s === "C" ? "added" : s === "D" ? "removed" : s === "R" ? "renamed" : "modified",
      previousPath: s === "R" ? first : undefined
    })
  }
  if (!options.head) {
    for (const path of git(["ls-files", "--others", "--exclude-standard", "-z", ...pathspecs], cwd).split("\0")) {
      if (path && isReviewable(path)) files.push({ path, status: "added" })
    }
  }
  return files
}

export function sourceAt(ref: string | undefined, path: string, cwd: string) {
  try {
    return ref ? git(["show", `${ref}:${path}`], cwd) : readFileSync(`${cwd}/${path}`, "utf-8")
  } catch {
    return undefined
  }
}
