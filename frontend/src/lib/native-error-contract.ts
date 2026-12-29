import { rawErrorMessage, readGoQuotedName } from "@/lib/go-error-message"

const permanentWorkspacePrefix = "workspace folder is missing"

export function isPermanentWorkspacePathError(cause: unknown): boolean {
  const message = rawErrorMessage(cause)
  if (!message.toLowerCase().startsWith(permanentWorkspacePrefix)) return false
  const suffix = message.slice(permanentWorkspacePrefix.length).replace(/^\s*:\s*/, "")
  const quoted = readGoQuotedName(suffix)
  return Boolean(quoted && suffix.slice(quoted.end).trim().toLowerCase() === "is not a folder")
}

/** Dismissing the folder picker is not a failure to report. There used to be a
    second one of these for an icon file picker; choosing an icon is a character
    from the system palette now, so nothing composes that message any more. */
export function isPickerSelectionCancelled(cause: unknown): boolean {
  return rawErrorMessage(cause).toLowerCase() === "folder selection cancelled"
}

export function isOutsideActiveWorkspaceError(cause: unknown): boolean {
  const message = rawErrorMessage(cause)
  const quoted = readGoQuotedName(message)
  return Boolean(quoted
    && message.slice(quoted.end).trim().toLowerCase() === "is outside the active workspace")
}

/** The folder that is open is not there, or is another one by now. */
export function isLostWorkspaceError(cause: unknown): boolean {
  return /^workspace folder (is unavailable|was replaced)\b/i.test(rawErrorMessage(cause))
}

/** The listing the reader is looking at is older than the folder. MDWN has no
 *  watcher, so a row can name a document that has since gone: clicking it
 *  refuses with this, correctly, and leaves the row where it was. Telling that
 *  apart from a document which is still listed and merely could not be read is
 *  what decides whether "Retry folder list" is worth offering - a fresh listing
 *  fixes the first and nothing about the second.
 *
 *  The phrase is the backend's own contract term, pinned on the Go side by
 *  error_contract_test.go for the save classifier that reads it too. */
export function isStaleWorkspaceListingError(cause: unknown): boolean {
  const message = rawErrorMessage(cause)
  const quoted = readGoQuotedName(message)
  return Boolean(quoted
    && message.slice(quoted.end).trim().toLowerCase() === "is no longer in this workspace")
}
