import { useLayoutEffect, useRef, useState, useId } from "react"

import { Button } from "@/components/ui/button"
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { displayErrorMessage } from "@/lib/go-error-message"
import { refusedField, useFocusAfterRefusal } from "@/lib/field-refusal"
import { t } from "@/lib/i18n"

interface CreateFolderDialogProps {
  open: boolean
  parent: string
  onOpenChange: (open: boolean) => void
  onCreate: (parent: string, name: string) => Promise<void>
}

export function CreateFolderDialog({ open, parent, onOpenChange, onCreate }: CreateFolderDialogProps) {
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
    if (!open) return
    // A name given up on last time, perhaps in another folder, is not the start
    // of this one.
    setName("")
    setRefusal(null)
  }, [open, parent])
  const changeOpen = (nextOpen: boolean) => {
    if (!nextOpen && submittingRef.current) return
    onOpenChange(nextOpen)
  }
  const submit = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!name.trim() || submittingRef.current) return
    const request = ++requestGeneration.current
    submittingRef.current = true
    setSubmitting(true)
    try {
      setRefusal(null)
      await onCreate(parent, name.trim())
      if (requestGeneration.current !== request) return
      setName("")
      onOpenChange(false)
    } catch (cause) {
      if (requestGeneration.current !== request) return
      // The workspace banner also carries this, but it sits behind this modal's
      // dimmed overlay: submitting used to leave the dialog open saying nothing.
      setRefusal(displayErrorMessage(cause))
    } finally {
      if (requestGeneration.current === request) {
        submittingRef.current = false
        setSubmitting(false)
      }
    }
  }
  return (
    <Dialog open={open} onOpenChange={changeOpen}>
      <DialogContent showCloseButton={!submitting}>
        <form onSubmit={submit}>
          <DialogHeader>
            <DialogTitle>{t("New folder")}</DialogTitle>
            <DialogDescription>
              {refusal
                ? <span id={refusalId} role="alert" className="block min-w-0 break-words text-destructive [overflow-wrap:anywhere]">{refusal}</span>
                : t("Create an ordinary folder in this workspace.")}
            </DialogDescription>
          </DialogHeader>
          <Input ref={field} {...refusedField(refusal, refusalId)} className="my-5 min-w-0" name="folder-name" aria-label={t("Folder name")} autoComplete="off" autoFocus disabled={submitting} value={name} onChange={(event) => { setName(event.target.value); setRefusal(null) }} placeholder={t("Folder name")} />
          <DialogFooter>
            <DialogClose disabled={submitting} render={<Button type="button" variant="outline" disabled={submitting} />}>{t("Cancel")}</DialogClose>
            <Button type="submit" disabled={!name.trim() || submitting}>{submitting ? t("Creating…") : t("Create")}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
