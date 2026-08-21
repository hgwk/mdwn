/** Entry mutations must be tied to the filesystem object the reader selected,
    not merely to a path where another object may have appeared meanwhile. */
export function requireEntryIdentity(identity: string | null | undefined, action: string): string {
  const captured = identity?.trim()
  if (captured) return captured
  throw new Error(`${action} could not be verified, so no change was made.`)
}
