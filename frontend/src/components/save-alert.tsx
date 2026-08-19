import { X } from "lucide-react"

import { Button } from "@/components/ui/button"
import type { Conflict } from "@/hooks/use-workspace"

interface SaveAlertProps {
  error: string | null
  /** Why a requested action did not happen. A failing save already owns the
      banner, so a refusal that follows from it would otherwise be invisible. */
  actionError?: string | null
  conflict: Conflict | null
  missingPath: string | null
  readOnlyName?: string | null
  busy?: boolean
  onResolve: (choice: "keepMine" | "useDisk") => void
  onRestore: () => void
  onDismiss: () => void
}

/** A failed save used to leave nothing on screen but the word "Save failed".
    This says what happened and, when the file moved under us, offers the two
    ways out instead of leaving the edit stranded in memory. */
export function SaveAlert({ error, actionError, conflict, missingPath, readOnlyName, busy = false, onResolve, onRestore, onDismiss }: SaveAlertProps) {
  if (!error && !actionError && !conflict && !missingPath && !readOnlyName) return null
  const refusal = actionError && actionError !== error ? actionError : null
  // Whichever failure there is leads, and a second sentence only appears when
  // both a cause and a refusal that followed from it are present.
  const leading = error ?? refusal
  const following = error && refusal ? refusal : null

  // Nothing has gone wrong yet - this is a standing note, so it does not wear
  // the destructive marker a failure does. A real failure outranks it.
  if (!leading && !conflict && !missingPath) {
    return (
      <div role="status" className="flex shrink-0 items-center gap-3 border-b bg-muted px-4 py-2 text-[11px] leading-5 text-muted-foreground">
        <span aria-hidden className="size-1.5 shrink-0 bg-muted-foreground" />
        <span className="min-w-0 flex-1">
          “{readOnlyName}” is read-only. Edits cannot be saved until the file is unlocked.
        </span>
      </div>
    )
  }

  return (
    <div
      role="alert"
      className="flex shrink-0 items-center gap-3 border-b bg-muted px-4 py-2 text-[11px] leading-5"
    >
      <span aria-hidden className="size-1.5 shrink-0 bg-destructive" />
      {missingPath ? (
        <>
          <span className="min-w-0 flex-1">
            This file is no longer on disk. Your edit is the only copy left.
          </span>
          <Button size="xs" variant="outline" disabled={busy} onClick={onRestore}>
            {busy ? "Checking…" : "Save it again"}
          </Button>
        </>
      ) : conflict ? (
        <>
          <span className="min-w-0 flex-1">
            This file changed on disk since you opened it. Saving now would overwrite the other change.
          </span>
          <Button size="xs" variant="outline" disabled={busy} onClick={() => onResolve("keepMine")}>
            Keep my version
          </Button>
          <Button size="xs" variant="outline" disabled={busy} onClick={() => onResolve("useDisk")}>
            Use the version on disk
          </Button>
        </>
      ) : (
        <>
          <span className="min-w-0 flex-1 text-destructive">
            {leading?.replace(/^Error:\s*/, "")}
            {following && <span className="block text-muted-foreground">{following.replace(/^Error:\s*/, "")}</span>}
          </span>
          <Button size="icon-xs" variant="ghost" aria-label="Dismiss" onClick={onDismiss}>
            <X />
          </Button>
        </>
      )}
    </div>
  )
}
