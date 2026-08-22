import { displayErrorMessage, readGoQuotedName } from "@/lib/go-error-message"

const permanentWorkspacePrefix = "workspace folder is missing"

export function isPermanentWorkspacePathError(cause: unknown): boolean {
  const message = displayErrorMessage(cause)
  if (!message.toLowerCase().startsWith(permanentWorkspacePrefix)) return false
  const suffix = message.slice(permanentWorkspacePrefix.length).replace(/^\s*:\s*/, "")
  const quoted = readGoQuotedName(suffix)
  return Boolean(quoted && suffix.slice(quoted.end).trim().toLowerCase() === "is not a folder")
}

/** Dismissing the folder picker is not a failure to report. There used to be a
    second one of these for an icon file picker; choosing an icon is a character
    from the system palette now, so nothing composes that message any more. */
export function isPickerSelectionCancelled(cause: unknown): boolean {
  return displayErrorMessage(cause).toLowerCase() === "folder selection cancelled"
}

export function isOutsideActiveWorkspaceError(cause: unknown): boolean {
  const message = displayErrorMessage(cause)
  const quoted = readGoQuotedName(message)
  return Boolean(quoted
    && message.slice(quoted.end).trim().toLowerCase() === "is outside the active workspace")
}
