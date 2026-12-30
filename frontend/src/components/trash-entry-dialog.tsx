import { useLayoutEffect, useRef, useState } from "react"

import { Button } from "@/components/ui/button"
import { useFocusAfterRefusal } from "@/lib/field-refusal"
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog"
import { shortenName } from "@/lib/display-name"
import { cancelledByTheReader } from "@/hooks/use-unsaved-guard"
import type { TrashTarget, WorkspaceEntry } from "@/types"
import { displayErrorMessage } from "@/lib/go-error-message"
import { countDocuments } from "@/lib/count-documents"
import { useLastShown } from "@/lib/last-shown"
import { t } from "@/lib/i18n"

interface TrashEntryDialogProps {
  target: TrashTarget | null
  onOpenChange: (open: boolean) => void
  onTrash: (path: string, identity: string) => Promise<void>
  displayName: string
  recoverable: boolean
}

/** Trashing a folder is the least reversible thing MDWN does, and the prompt
    used to read the same whether the folder held one note or three hundred.
    So it counts - but the count is of what MDWN shows, and a folder holds more
    than that: the scan passes over anything beginning with a dot, symbolic
    links, and every file that is not Markdown, and all of it goes to Trash with
    the folder. Measured in the app on a folder of seven files - two documents, a
    .csv, a .txt, a .png, a .env and a .git - the prompt said "the 2 documents
    inside it", which was the reader's entire picture of that folder at the one
    moment it mattered. The count stays, because scale is what it is for; the
    sentence no longer implies the documents are all of it.

    Nothing is claimed for a folder MDWN sees nothing in, because it cannot tell
    an empty folder from one holding only hidden files without walking the very
    entries it skips. */
function subject(entry: WorkspaceEntry) {
  if (!entry.isDir) return t("The document")
  const total = countDocuments(entry.children ?? [])
  if (total === 0) return t("The folder")
  const documents = t(total === 1 ? "one document" : "{count} documents", { count: total })
  return t("The folder and everything in it, including {documents},", { documents })
}

export function TrashEntryDialog({ target, onOpenChange, onTrash, displayName, recoverable }: TrashEntryDialogProps) {
  const entry = useLastShown(target)?.entry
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
    submittingRef.current = false
    setSubmitting(false)
    if (target) setRefusal(null)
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
        if (requestGeneration.current !== request) return
        // The reader's own "no" is not a refusal to show them.
        if (cancelledByTheReader(cause)) return
        setRefusal(displayErrorMessage(cause))
      })
      .finally(() => {
        if (requestGeneration.current === request) {
          submittingRef.current = false
          setSubmitting(false)
        }
      })
  }

  return (
    <AlertDialog open={Boolean(target)} onOpenChange={changeOpen}>
      <AlertDialogContent>
        <AlertDialogHeader>
          {/* A 240 character name ran this title 1515px past the dialog and off the
              window, leaving neither button on screen. */}
          <AlertDialogTitle className="[overflow-wrap:anywhere]">
            {t("Move “{name}” to {place}?", { name: shortenName(entry?.name ?? ""), place: displayName })}
          </AlertDialogTitle>
          <AlertDialogDescription>
            {refusal
              ? <span role="alert" className="block min-w-0 text-destructive [overflow-wrap:anywhere]">{refusal}</span>
              : t(recoverable ? "{subject} can be recovered from {place}." : "{subject} will be removed by the operating system.", { subject: entry ? subject(entry) : t("The document"), place: displayName })}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={submitting} render={<Button ref={wayOut} variant="outline" disabled={submitting} />}>{t("Cancel")}</AlertDialogCancel>
          <AlertDialogAction disabled={submitting} render={<Button variant="destructive" disabled={submitting} />} onClick={confirm}>
            {submitting ? t("Moving…") : t("Move to {place}", { place: displayName })}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
