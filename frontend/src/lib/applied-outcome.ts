import { backendMessage, t } from "@/lib/i18n"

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
  if (result?.applied === true) return result.warning ? { ...result, warning: backendMessage(result.warning) } : result
  const warning = result?.warning?.trim()
  throw new Error(`${t("{action} was not applied.", { action })}${warning ? ` ${backendMessage(warning)}` : ""}`)
}
