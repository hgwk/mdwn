import { X } from "lucide-react"

import { Button } from "@/components/ui/button"
import { useFocusWhileWorking } from "@/lib/field-refusal"
import { shortenPath } from "@/lib/display-name"
import {
  isRetryableDocumentSaveIssue,
  sameDocumentName,
  type DocumentSaveIssue,
} from "@/lib/document-save-issue"
import { readGoQuotedName } from "@/lib/go-error-message"
import { pathName } from "@/lib/remap-path"
import { backendMessage, t, tn } from "@/lib/i18n"

interface SaveAlertProps {
  issue: DocumentSaveIssue | null
  issueLabel?: string | null
  actionError?: string | null
  readOnlyName?: string | null
  busy?: boolean
  /** Whether both changes can be kept, or the line where they meet. */
  both?: "ready" | { overlapLine: number } | null
  /** How many lines only the file has, which keeping the reader's text takes off the disk. */
  removes?: number
  onPreviewBoth?: () => void
  onResolve: (path: string, choice: "keepMine" | "useDisk") => void
  onRestore: (path: string) => void
  onRetry: (path: string) => void
  onDismiss: (issuePath: string | null) => void
}

const cleanError = (value: string) => value.replace(/^Error:\s*/, "").trim()

/** The reason without the name in front of it.

    The headline above already named the document, and every generic message from
    the backend opens with that same name in its own straight quotes, so a single
    failure read as two: “note.md” could not be saved. "note.md" cannot be written
    here. The guard beside this one only caught a detail that repeated the whole
    headline word for word, which no real message does.

    The name only comes off when it is this document's. The banner can be showing
    a failure that belongs to a different one, and there the name is the only
    thing saying so. */
function reasonOnly(message: string, path: string): string {
  const quoted = readGoQuotedName(message)
  if (!quoted || !sameDocumentName(path, quoted.name)) return message
  // The other languages set what is wrong after a colon.
  const rest = message.slice(quoted.end).replace(/^[:：\s]+/, "").trim()
  if (!rest) return message
  return rest.charAt(0).toUpperCase() + rest.slice(1)
}

function IssueText({ issue, label }: { issue: DocumentSaveIssue; label: string }) {
  const folder = issue.locationName ?? ""
  const say = (text: string) => <>{t(text, { name: label, folder })}</>
  switch (issue.kind) {
    case "conflict":
      return say(t("“{name}” changed on disk since you opened it. Saving now would overwrite the other change."))
    case "missing":
      return say(t("“{name}” is no longer on disk. The text here may be the only copy left."))
    case "workspace-unavailable":
      return <>{say(folder
        ? t("“{name}” cannot be saved because workspace folder “{folder}” is unavailable. Its text is still held in MDWN.")
        : t("“{name}” cannot be saved because the workspace folder is unavailable. Its text is still held in MDWN."))} {t(issue.detail?.toLowerCase().includes("permission denied")
        ? "Restore access to the folder, then retry." : "Reconnect or put the folder back, then retry.")}</>
    case "workspace-missing":
      return say(folder
        ? t("“{name}” cannot be saved because workspace location “{folder}” is no longer a folder. Your edit is still held in MDWN. Restore the original workspace folder, then retry.")
        : t("“{name}” cannot be saved because the workspace location is no longer a folder. Your edit is still held in MDWN. Restore the original workspace folder, then retry."))
    case "parent-missing":
      return say(folder
        ? t("“{name}” cannot be saved because its parent folder “{folder}” is missing. Its text is still held in MDWN. Recreate the folder, then retry.")
        : t("“{name}” cannot be saved because a parent folder is missing. Its text is still held in MDWN. Recreate the folder, then retry."))
    case "workspace-replaced":
      return say(folder
        ? t("“{name}” cannot be saved because workspace folder “{folder}” was replaced. Your edit is still held in MDWN. Put the original workspace folder back, then retry.")
        : t("“{name}” cannot be saved because the workspace folder was replaced. Your edit is still held in MDWN. Put the original workspace folder back, then retry."))
    case "read-only":
      return say(t("“{name}” cannot be saved: the document or its folder is read-only. Your edit is still held in MDWN. Allow writing, then retry."))
    case "locked":
      return issue.program
        ? <>{tn("“{name}” cannot be saved because it is open in another program, “{program}”. Your edit is still held in MDWN, and is saved once that program lets go of the file.", { name: label, program: <bdi>{issue.program}</bdi> })}</>
        : say(t("“{name}” cannot be saved because it is open in another program. Your edit is still held in MDWN, and is saved once that program lets go of the file."))
    default:
      return say(t("“{name}” could not be saved."))
  }
}

export function SaveAlert({
  issue, issueLabel, actionError, readOnlyName, busy = false, both = null, removes = 0, onPreviewBoth,
  onResolve, onRestore, onRetry, onDismiss,
}: SaveAlertProps) {
  // Disabled while the attempt runs, and disabling the button the reader pressed
  // drops the focus to the body. Each action holds its own, so the one they used
  // is the one that comes back.
  const retrySave = useFocusWhileWorking<HTMLButtonElement>(busy)
  const restoreAgain = useFocusWhileWorking<HTMLButtonElement>(busy)
  const keepMine = useFocusWhileWorking<HTMLButtonElement>(busy)
  const useDisk = useFocusWhileWorking<HTMLButtonElement>(busy)
  if (!issue && !actionError && !readOnlyName) return null
  if (!issue && !actionError) {
    return (
      <div role="status" className="flex shrink-0 flex-wrap items-center justify-end gap-x-3 gap-y-1 border-b bg-muted px-4 py-2 text-[11px] leading-5 text-muted-foreground">
        <span aria-hidden className="size-1.5 shrink-0 bg-muted-foreground" />
        <span className="min-w-0 flex-1 basis-72 [overflow-wrap:anywhere]">
          {t("“{name}” cannot be saved: the document or its folder is read-only.", { name: shortenPath(readOnlyName ?? "") })}
        </span>
      </div>
    )
  }

  // A document's name is a workspace-relative path, so this is unbounded: a
  // document 120/120/200 characters deep made this banner 531 characters over
  // five lines, pushing the editor down 97px. Shortened from the front, because
  // the file name at the end is what identifies it.
  const fullLabel = issue ? issueLabel || pathName(issue.path) : null
  const label = fullLabel === null ? null : shortenPath(fullLabel)
  // This strip and the operation strip are siblings and can be on screen at
  // once, which puts their controls in one list. That one names what its X
  // closes - "Dismiss action error" - and this one said only "Dismiss", so the
  // list held two dismiss buttons and one of them did not say what it dismissed.
  // The last branch below shows either a save failure or, with no issue, the
  // action error itself, so its name says which.
  const actionDetail = actionError ? cleanError(actionError) : null
  const showActionDetail = issue && actionDetail
    && actionDetail !== issue.message
    && actionDetail !== issue.detail

  return (
    <>
      <div
      role="alert"
      aria-busy={issue && busy ? true : undefined}
      className="flex shrink-0 flex-wrap items-center justify-end gap-x-3 gap-y-1 border-b bg-muted px-4 py-2 text-[11px] leading-5"
    >
      <span aria-hidden className="size-1.5 shrink-0 bg-destructive" />
      <span className="min-w-0 flex-1 basis-72 [overflow-wrap:anywhere]" title={issue?.path}>
        {issue && label ? <IssueText issue={issue} label={label} /> : actionDetail}
        {issue?.detail && <span className="block text-muted-foreground">{backendMessage(issue.detail)}</span>}
        {issue?.kind === "generic" && issue.message !== t("“{name}” could not be saved.", { name: label ?? "" }) && (
          <span className="block text-muted-foreground">{reasonOnly(issue.message, issue.path)}</span>
        )}
        {issue?.kind === "conflict" && both && both !== "ready" && (
          <span className="block text-muted-foreground">{t("Both changes touch line {line}, so only one version can be kept.", { line: both.overlapLine })}</span>
        )}
        {issue?.kind === "conflict" && removes > 0 && (
          <span className="block text-muted-foreground">{t(removes === 1 ? "Keeping yours removes 1 line that is only on disk." : "Keeping yours removes {count} lines that are only on disk.", { count: removes })}</span>
        )}
        {showActionDetail && <span className="block text-muted-foreground">{actionDetail}</span>}
      </span>
      {issue?.kind === "missing" ? (
        <Button ref={restoreAgain} size="xs" variant="outline" disabled={busy} onClick={() => onRestore(issue.path)}>
          {busy ? t("Checking…") : t("Save it again")}
        </Button>
      ) : issue && isRetryableDocumentSaveIssue(issue.kind) ? (
        <>
          <Button ref={retrySave} size="xs" variant="outline" disabled={busy} onClick={() => onRetry(issue.path)}>
            {busy ? t("Retrying…") : t("Retry save")}
          </Button>
          <Button size="icon-xs" variant="ghost" aria-label={t("Dismiss save failure")} disabled={busy} onClick={() => onDismiss(issue.path)}>
            <X />
          </Button>
        </>
      ) : issue?.kind === "conflict" && issue.diskVersion && issue.diskIdentity ? (
        <span className="flex flex-wrap justify-end gap-x-3 gap-y-1">
          {both === "ready" && (
            <Button size="xs" variant="outline" disabled={busy} onClick={onPreviewBoth}>
              {t("Keep both…")}
            </Button>
          )}
          <Button ref={keepMine} size="xs" variant="outline" disabled={busy} onClick={() => onResolve(issue.path, "keepMine")}>
            {t("Keep my version")}
          </Button>
          <Button ref={useDisk} size="xs" variant="outline" disabled={busy} onClick={() => onResolve(issue.path, "useDisk")}>
            {t("Use the version on disk")}
          </Button>
        </span>
      ) : issue?.kind === "conflict" ? (
        <span role="status" className="shrink-0 text-muted-foreground">{t("Checking the disk…")}</span>
      ) : (
        <Button size="icon-xs" variant="ghost" aria-label={issue ? t("Dismiss save failure") : t("Dismiss action error")} onClick={() => onDismiss(issue?.path ?? null)}>
          <X />
        </Button>
      )}
      </div>
      {issue && busy && <span role="status" aria-live="polite" className="sr-only">{t("Working on {name}.", { name: fullLabel ?? "" })}</span>}
    </>
  )
}
