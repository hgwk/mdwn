import { t } from "@/lib/i18n"

/** Entry mutations must be tied to the filesystem object the reader selected,
    not merely to a path where another object may have appeared meanwhile. */
export function requireEntryIdentity(identity: string | null | undefined, action: string): string {
  const captured = identity?.trim()
  if (captured) return captured
  throw new Error(t("{action} could not be verified, so no change was made.", { action }))
}
