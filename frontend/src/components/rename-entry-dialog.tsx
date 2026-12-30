import { useLayoutEffect, useRef, useState, useId } from "react"

import { Button } from "@/components/ui/button"
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import type { WorkspaceEntry } from "@/types"
import { displayErrorMessage } from "@/lib/go-error-message"
import { refusedField, useFocusAfterRefusal } from "@/lib/field-refusal"
import { useLastShown } from "@/lib/last-shown"
import { t } from "@/lib/i18n"

interface RenameEntryDialogProps {
  entry: WorkspaceEntry | null
  onOpenChange: (open: boolean) => void
  onRename: (path: string, name: string, expectedIdentity: string) => Promise<void>
}

export function RenameEntryDialog({ entry, onOpenChange, onRename }: RenameEntryDialogProps) {
  const isDir = useLastShown(entry)?.isDir
  const [name, setName] = useState("")
  const [refusal, setRefusal] = useState<string | null>(null)
  const refusalId = useId()
  // Disabled while the write is in flight, which drops the focus to the body; a
  // refusal brings the reader back to the name it is about.
  const field = useFocusAfterRefusal<HTMLInputElement>(refusal)
  const [submitting, setSubmitting] = useState(false)
  const submittingRef = useRef(false)
  const requestGeneration = useRef(0)

  useLayoutEffect(() => {
    requestGeneration.current += 1
    submittingRef.current = false
    setSubmitting(false)
    if (!entry) return
    setName(entry.name)
    setRefusal(null)
  }, [entry])

  const changeOpen = (open: boolean) => {
    if (!open && submittingRef.current) return
    onOpenChange(open)
  }

  const submit = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!entry || !name.trim() || submittingRef.current) return
    const request = ++requestGeneration.current
    const path = entry.path
    const expectedIdentity = entry.identity ?? ""
    submittingRef.current = true
    setSubmitting(true)
    try {
      setRefusal(null)
      await onRename(path, name.trim(), expectedIdentity)
      if (requestGeneration.current !== request) return
      onOpenChange(false)
    } catch (cause) {
      if (requestGeneration.current !== request) return
      // The workspace banner also carries this, but it sits behind this modal's
      // dimmed overlay: submitting used to leave the dialog open saying nothing,
      // so pressing Rename again looked like it did nothing at all.
      setRefusal(displayErrorMessage(cause))
    } finally {
      if (requestGeneration.current === request) {
        submittingRef.current = false
        setSubmitting(false)
      }
    }
  }

  return (
    <Dialog open={Boolean(entry)} onOpenChange={changeOpen}>
      <DialogContent showCloseButton={!submitting}>
        <form onSubmit={submit}>
          <DialogHeader>
            <DialogTitle>{t(isDir ? "Rename folder" : "Rename document")}</DialogTitle>
            <DialogDescription>
              {refusal
                ? <span id={refusalId} role="alert" className="block min-w-0 break-words text-destructive [overflow-wrap:anywhere]">{refusal}</span>
                : t("The item stays in its current folder.")}
            </DialogDescription>
          </DialogHeader>
          <Input ref={field} {...refusedField(refusal, refusalId)} className="my-5 min-w-0" name="entry-name" aria-label={isDir ? t("Folder name") : t("Document name")} autoComplete="off" autoFocus disabled={submitting} value={name} onChange={(event) => { setName(event.target.value); setRefusal(null) }} />
          <DialogFooter>
            <DialogClose disabled={submitting} render={<Button type="button" variant="outline" disabled={submitting} />}>{t("Cancel")}</DialogClose>
            <Button type="submit" disabled={!name.trim() || submitting}>{submitting ? t("Renaming…") : t("Rename")}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
