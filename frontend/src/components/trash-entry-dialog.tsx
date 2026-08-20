import { useEffect, useState } from "react"

import { Button } from "@/components/ui/button"
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog"
import type { WorkspaceEntry } from "@/types"

interface TrashEntryDialogProps {
  entry: WorkspaceEntry | null
  onOpenChange: (open: boolean) => void
  onTrash: (path: string) => Promise<void>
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

export function TrashEntryDialog({ entry, onOpenChange, onTrash, displayName, recoverable }: TrashEntryDialogProps) {
  const [refusal, setRefusal] = useState<string | null>(null)

  useEffect(() => setRefusal(null), [entry])

  // The workspace banner also carries this, but it sits behind the dimmed
  // overlay: confirming a trash that cannot happen used to leave the prompt open
  // saying nothing, so pressing the destructive button again looked inert.
  const confirm = () => {
    if (!entry) return
    setRefusal(null)
    void onTrash(entry.path)
      .then(() => onOpenChange(false))
      .catch((cause) => setRefusal(String(cause).replace(/^Error:\s*/, "")))
  }

  return (
    <AlertDialog open={Boolean(entry)} onOpenChange={onOpenChange}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Move “{entry?.name}” to {displayName}?</AlertDialogTitle>
          <AlertDialogDescription>
            {refusal
              ? <span role="alert" className="text-destructive">{refusal}</span>
              : `${entry ? subject(entry) : "The document"} ${recoverable ? `can be recovered from ${displayName}.` : "will be removed by the operating system."}`}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel render={<Button variant="outline" />}>Cancel</AlertDialogCancel>
          <AlertDialogAction render={<Button variant="destructive" />} onClick={confirm}>
            Move to {displayName}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
