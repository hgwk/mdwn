export interface AppliedOutcome {
  applied: boolean
  warning?: string
}

/** A resolved Wails promise is not enough to prove a filesystem mutation
    happened: mutation result models carry an explicit applied bit so malformed
    or future backend responses cannot make the UI invent a disk change. */
export function requireApplied<T extends AppliedOutcome>(
  result: T | null | undefined,
  action: string,
): T {
  if (result?.applied === true) return result
  const warning = result?.warning?.trim()
  throw new Error(`${action} was not applied.${warning ? ` ${warning}` : ""}`)
}
