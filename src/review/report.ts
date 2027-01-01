/** What a review finds, for the renderers and `--format json`. */
export interface MachineSize {
  readonly states: number
  readonly transitions: number
}

export interface ReviewMachine {
  readonly id: string
  readonly kind: "added" | "removed" | "changed" | "unchanged"
  readonly before?: MachineSize | undefined
  readonly after?: MachineSize | undefined
  readonly statesAdded: ReadonlyArray<string>
  readonly statesRemoved: ReadonlyArray<string>
  readonly transitionsAdded: ReadonlyArray<string>
  readonly transitionsRemoved: ReadonlyArray<string>
  /** States nothing can enter at head that something could enter at base. */
  readonly newlyUnreachable: ReadonlyArray<string>
  /** Transition functions at head whose target can't be read, that base didn't have. */
  readonly newlyUnresolved: ReadonlyArray<string>
  /** States that kept their name but changed kind or initial child: `open: atomic → final`. */
  readonly statesChanged: ReadonlyArray<string>
  /** What kept its place but does something else: a guard, a delay, what runs on entry or exit, what is invoked. */
  readonly behaviorChanged: ReadonlyArray<string>
  /** Statechart of the change, for added and changed machines. */
  readonly mermaid?: string | undefined
  /** The machine at each ref as MachineJSON, for a link that opens the change. */
  readonly definition?: string | undefined
  readonly baseDefinition?: string | undefined
}

export interface ReviewFile {
  readonly path: string
  readonly status: "added" | "modified" | "removed" | "renamed"
  readonly previousPath?: string | undefined
  readonly machines: ReadonlyArray<ReviewMachine>
  /** Why the file couldn't be evaluated, at either ref. */
  readonly error?: string | undefined
}

export interface ReviewReport {
  readonly base: string
  readonly head: string
  readonly files: ReadonlyArray<ReviewFile>
  readonly risk: "low" | "moderate" | "high"
}

export const removalsOf = (m: ReviewMachine) =>
  m.kind === "removed" ? 1 : m.statesRemoved.length + m.transitionsRemoved.length + m.newlyUnreachable.length

export function riskOf(files: ReadonlyArray<ReviewFile>): ReviewReport["risk"] {
  const machines = files.flatMap((f) => f.machines)
  if (machines.some((m) => removalsOf(m) > 0)) return "high"
  const warns = (m: ReviewMachine) => m.newlyUnresolved.length + m.statesChanged.length + m.behaviorChanged.length > 0
  if (files.some((f) => f.error) || machines.some(warns)) return "moderate"
  return "low"
}
