import { shortenName } from "@/lib/display-name"
import { displayErrorMessage, rawErrorMessage, readGoQuotedName } from "@/lib/go-error-message"
import { t } from "@/lib/i18n"

export type DocumentSaveIssueKind =
  | "conflict"
  | "missing"
  | "workspace-unavailable"
  | "workspace-missing"
  | "parent-missing"
  | "workspace-replaced"
  | "read-only"
  | "locked"
  | "generic"

export interface DocumentSaveIssue {
  path: string
  kind: DocumentSaveIssueKind
  message: string
  detail?: string
  locationName?: string
  /** Which one has the file open, when it could be told. */
  program?: string
  diskContent?: string
  diskVersion?: string
  diskIdentity?: string
  /** The text the unsaved edit began from, when it is known. */
  baseContent?: string
}

const retryableByKind: Record<DocumentSaveIssueKind, boolean> = {
  conflict: false,
  missing: false,
  "workspace-unavailable": true,
  "workspace-missing": true,
  "parent-missing": true,
  "workspace-replaced": true,
  "read-only": true,
  locked: true,
  generic: false,
}

export function isRetryableDocumentSaveIssue(kind: DocumentSaveIssueKind): boolean {
  return retryableByKind[kind]
}

export function attachVerifiedDisk(
  issue: DocumentSaveIssue,
  disk: { content: string; version: string; identity?: string },
): DocumentSaveIssue {
  if (!disk.identity?.trim()) {
    return {
      path: issue.path,
      kind: "generic",
      message: t("The current file could not be verified, so MDWN will not overwrite it."),
      detail: t("Close and reopen the document, or check access to its folder."),
    }
  }
  return {
    ...issue, diskContent: disk.content, diskVersion: disk.version,
    diskIdentity: disk.identity,
  }
}

function pathBase(path: string): { name: string; caseInsensitive: boolean } {
  const windows = /^[a-z]:[\\/]/i.test(path) || path.startsWith("\\\\")
  const separator = windows ? /[\\/]/ : /\//
  return { name: path.split(separator).filter(Boolean).at(-1) ?? path, caseInsensitive: windows }
}

export function sameDocumentName(path: string, name: string): boolean {
  const base = pathBase(path)
  // The backend cuts a long one short in some sentences and not in others.
  if (shortenName(base.name) === name) return true
  return base.caseInsensitive ? base.name.toLowerCase() === name.toLowerCase() : base.name === name
}

function locationAfter(message: string, phrase: string): { locationName?: string; detail?: string } {
  const index = message.toLowerCase().indexOf(phrase)
  if (index < 0) return {}
  const suffix = message.slice(index + phrase.length).replace(/^\s*:\s*/, "").trim()
  const quoted = readGoQuotedName(suffix)
  if (quoted) {
    const detail = suffix.slice(quoted.end).replace(/^\s*:\s*/, "").trim()
    return { locationName: quoted.name, ...(detail ? { detail } : {}) }
  }
  return { locationName: suffix.replace(/\s+is not a folder.*$/i, "").trim() || undefined }
}

/** Classifies only failures from a document save/read recovery path. Entry
    operation refusals deliberately stay outside this contract. */
export function classifyDocumentSaveFailure(path: string, cause: unknown): DocumentSaveIssue {
  // Read in the form the backend wrote, shown in the form the reader wrote.
  const message = rawErrorMessage(cause)
  const lower = message.toLowerCase()
  const base = { path, message: displayErrorMessage(cause) }

  const conflictContract = "changed on disk since it was opened"
  const quoted = readGoQuotedName(message)
  if (quoted) {
    const contract = message.slice(quoted.end).trimStart()
    const lowerContract = contract.toLowerCase()
    if (lowerContract === "parent folder is missing from the workspace") {
      return { ...base, kind: "parent-missing", locationName: quoted.name }
    }
    if (lowerContract === "is no longer in this workspace") {
      return sameDocumentName(path, quoted.name)
        ? { ...base, kind: "missing" }
        : { ...base, kind: "parent-missing", locationName: quoted.name }
    }
    if (!sameDocumentName(path, quoted.name)) return { ...base, kind: "generic" }
    if (lowerContract.startsWith(conflictContract)) {
      const remainder = contract.slice(conflictContract.length)
      if (!remainder.trim() || /^\s*:\s*.+$/.test(remainder)) {
        const detail = /^\s*:\s*(.+)$/.exec(remainder)?.[1]?.trim()
        const conflictMessage = `${message.slice(0, quoted.end)} ${conflictContract}`
        return { ...base, kind: "conflict", message: detail ? conflictMessage : message, ...(detail ? { detail } : {}) }
      }
    }
    if (lowerContract === "is no longer on disk") return { ...base, kind: "missing" }
    if (lowerContract === "is read-only") return { ...base, kind: "read-only" }
    // A folder the reader cannot write to refuses the save at write time rather
    // than being noticed when the document opened, and the backend says so in a
    // different sentence. It is the same situation and the same fix - change the
    // permission and save again - so it gets the same kind, which carries the
    // Retry save button. Only for a permission refusal: the other causes this
    // sentence can carry, a full disk or a read-only volume, are not that.
    if (lowerContract.startsWith("cannot be written here") && lowerContract.includes("permission denied")) {
      return { ...base, kind: "read-only" }
    }
    const lockedContract = "is open in another program"
    if (lowerContract === lockedContract) return { ...base, kind: "locked" }
    if (lowerContract.startsWith(`${lockedContract}: `)) {
      return { ...base, kind: "locked", program: readGoQuotedName(contract.slice(lockedContract.length + 2))?.name }
    }
    return { ...base, kind: "generic" }
  }
  if (lower === "document changed on disk") return { ...base, kind: "conflict" }
  if (lower === "document is no longer on disk") return { ...base, kind: "missing" }

  const unavailable = "workspace folder is unavailable"
  if (lower.startsWith(unavailable)) {
    return { ...base, kind: "workspace-unavailable", ...locationAfter(message, unavailable) }
  }
  const replaced = "workspace folder was replaced"
  if (lower.startsWith(replaced)) {
    return { ...base, kind: "workspace-replaced", ...locationAfter(message, replaced) }
  }
  if (lower === "workspace directory changed") return { ...base, kind: "workspace-replaced" }

  const legacyWorkspace = "workspace folder is missing"
  if (lower.startsWith(legacyWorkspace)) {
    const location = locationAfter(message, legacyWorkspace)
    // Before the backend distinguished ENOENT from a confirmed non-directory,
    // this phrase meant either. Preserve the recoverable interpretation unless
    // the message positively says another object occupies the location.
    const kind = /\bis not a folder\b/i.test(message) ? "workspace-missing" : "workspace-unavailable"
    return { ...base, kind, locationName: location.locationName }
  }

  const trailingParent = "parent folder is missing from the workspace"
  if (lower.startsWith(trailingParent)) {
    return { ...base, kind: "parent-missing", ...locationAfter(message, trailingParent) }
  }
  return { ...base, kind: "generic" }
}
