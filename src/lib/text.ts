/** What a thrown value says. */
export const errorMessage = (cause: unknown) => (cause instanceof Error ? cause.message : String(cause))

export const plural = (count: number, noun: string) => `${count} ${noun}${count === 1 ? "" : "s"}`
