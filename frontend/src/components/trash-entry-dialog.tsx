import { useLayoutEffect, useRef, useState } from "react"

import { Button } from "@/components/ui/button"
import { useFocusAfterRefusal } from "@/lib/field-refusal"
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog"
import { shortenName } from "@/lib/display-name"
import type { TrashTarget, WorkspaceEntry } from "@/types"
import { displayErrorMessage } from "@/lib/go-error-message"

interface TrashEntryDialogProps {
  target: TrashTarget | null
  onOpenChange: (open: boolean) => void
  onTrash: (path: string, identity: string) => Promise<void>
  displayName: string
  recoverable: boolean
}

function countDocuments(entries: WorkspaceEntry[]): number {
  return entries.reduce((total, entry) => total + (entry.isDir ? countDocuments(entry.children ?? []) : 1), 0)
}

/** Trashing a folder is the least reversible thing MDWN does, and the prompt
    used to read the same whether the folder held one note or three hundred. */
function subject(entry: WorkspaceEntry) {
  if (!entry.isDir) return "The document"
  const total = countDocuments(entry.children ?? [])
  if (total === 0) return "The folder"
  if (total === 1) return "The folder and the document inside it"
  return `The folder and the ${total} documents inside it`
}

export function TrashEntryDialog({ target, onOpenChange, onTrash, displayName, recoverable }: TrashEntryDialogProps) {
  const entry = target?.entry ?? null
  const [refusal, setRefusal] = useState<string | null>(null)
  // Both buttons are disabled while the trash call runs, and disabling the one
  // the reader pressed drops the focus to the body. A refusal leaves them on
  // Cancel: the way out of an alert whose only other control is destructive.
  const wayOut = useFocusAfterRefusal<HTMLButtonElement>(refusal)
  const [submitting, setSubmitting] = useState(false)
  const submittingRef = useRef(false)
  const requestGeneration = useRef(0)

  useLayoutEffect(() => {
    requestGeneration.current += 1
    setRefusal(null)
    submittingRef.current = false
    setSubmitting(false)
  }, [target])

  const changeOpen = (open: boolean) => {
    if (!open && submittingRef.current) return
    onOpenChange(open)
  }

  // The workspace banner also carries this, but it sits behind the dimmed
  // overlay: confirming a trash that cannot happen used to leave the prompt open
  // saying nothing, so pressing the destructive button again looked inert.
  const confirm = () => {
    if (!target || submittingRef.current) return
    const request = ++requestGeneration.current
    submittingRef.current = true
    setSubmitting(true)
    setRefusal(null)
    void onTrash(target.entry.path, target.identity)
      .then(() => {
        if (requestGeneration.current === request) onOpenChange(false)
      })
      .catch((cause) => {
        if (requestGeneration.current === request) setRefusal(displayErrorMessage(cause))
      })
      .finally(() => {
        if (requestGeneration.current === request) {
          submittingRef.current = false
          setSubmitting(false)
        }
      })
  }

  return (
    <AlertDialog open={Boolean(entry)} onOpenChange={changeOpen}>
      <AlertDialogContent>
        <AlertDialogHeader>
          {/* A 240 character name ran this title 1515px past the dialog and off the
              window, leaving neither button on screen. */}
          <AlertDialogTitle className="[overflow-wrap:anywhere]">
            Move “{shortenName(entry?.name ?? "")}” to {displayName}?
          </AlertDialogTitle>
          <AlertDialogDescription>
            {refusal
              ? <span role="alert" className="block min-w-0 text-destructive [overflow-wrap:anywhere]">{refusal}</span>
              : `${entry ? subject(entry) : "The document"} ${recoverable ? `can be recovered from ${displayName}.` : "will be removed by the operating system."}`}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={submitting} render={<Button ref={wayOut} variant="outline" disabled={submitting} />}>Cancel</AlertDialogCancel>
          <AlertDialogAction disabled={submitting} render={<Button variant="destructive" disabled={submitting} />} onClick={confirm}>
            {submitting ? "Moving…" : `Move to ${displayName}`}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
