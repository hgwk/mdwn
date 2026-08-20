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
  const detailLines = (suppress: RegExp) => [...new Set([error, actionError]
    .filter((value): value is string => Boolean(value))
    .map((value) => value.replace(/^Error:\s*/, ""))
    .filter((value) => !suppress.test(value)))]
  // A save reaches its document through the folder it lives in, so a folder that
  // has gone stops it just as a vanished file does - and the reader is in the
  // same position either way, holding the only copy of their edit. This used to
  // be the bare refusal with nothing but Dismiss, while the vanished-file case
  // right beside it said so and offered to write the text out again. Verified in
  // the app: once the folder is back the next keystroke turns this into that
  // offer, so naming the folder is all the reader needs.
  const goneFolder = /"([^"]+)" is no longer in this workspace/.exec(error ?? "")?.[1] ?? null
  // The workspace itself, rather than a folder inside it - a renamed folder or an
  // unplugged drive. This phrase only ever went to the startup reopen, which
  // forgets the workspace without showing anything, so it was never written as a
  // sentence for a reader.
  const goneWorkspace = /workspace folder is missing:\s*(.+)$/.exec(error ?? "")?.[1]?.trim() ?? null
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
          {/* Two things stop a save: a read-only document, and a folder that
              takes no new entries - the rename needs a temporary file beside the
              document. Naming only the file was untrue for the second. */}
          “{readOnlyName}” cannot be saved: the document or its folder is read-only.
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
            {detailLines(/^"[^"]+" is no longer on disk$/i).map((detail) => <span key={detail} className="block text-muted-foreground">{detail}</span>)}
          </span>
          <Button size="xs" variant="outline" disabled={busy} onClick={onRestore}>
            {busy ? "Checking…" : "Save it again"}
          </Button>
        </>
      ) : goneWorkspace ? (
        <>
          <span className="min-w-0 flex-1">
            The workspace folder “{goneWorkspace}” is no longer where MDWN left it. Your edit is the only copy left — put the folder back to save it.
          </span>
          <Button size="icon-xs" variant="ghost" aria-label="Dismiss" onClick={onDismiss}>
            <X />
          </Button>
        </>
      ) : goneFolder ? (
        <>
          <span className="min-w-0 flex-1">
            The folder “{goneFolder}” is no longer in this workspace. Your edit is the only copy left — recreate the folder to save it.
          </span>
          <Button size="icon-xs" variant="ghost" aria-label="Dismiss" onClick={onDismiss}>
            <X />
          </Button>
        </>
      ) : conflict ? (
        <>
          <span className="min-w-0 flex-1">
            This file changed on disk since you opened it. Saving now would overwrite the other change.
            {detailLines(/^"[^"]+" changed on disk since it was opened$/i).map((detail) => <span key={detail} className="block text-muted-foreground">{detail}</span>)}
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
