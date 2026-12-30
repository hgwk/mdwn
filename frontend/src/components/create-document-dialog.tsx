import { useLayoutEffect, useRef, useState, useId } from "react"

import { Button } from "@/components/ui/button"
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { HeldTyping } from "@/components/held-typing"
import { focusToReturnTo } from "@/lib/dialog-focus-return"
import { frontEditor } from "@/lib/front-editor"
import { deliverTyping } from "@/lib/held-typing"
import { whenNoSyllableIsOpen } from "@/lib/reader-typing"
import { documentFileName } from "@/lib/refuse-open-name"
import { displayErrorMessage } from "@/lib/go-error-message"
import { refusedField, useFocusAfterRefusal } from "@/lib/field-refusal"
import { t } from "@/lib/i18n"

interface CreateDocumentDialogProps {
  open: boolean
  workspacePath: string
  onOpenChange: (open: boolean) => void
  /** Answers with the path of the file it made. */
  onCreate: (parent: string, name: string) => Promise<string>
  /** Told what could not be taken for it while it is being made. */
  onRefused?: (message: string) => void
}

export function CreateDocumentDialog({ open, workspacePath, onOpenChange, onCreate, onRefused }: CreateDocumentDialogProps) {
  const [name, setName] = useState("")
  const [refusal, setRefusal] = useState<string | null>(null)
  const refusalId = useId()
  // Disabled while the write is in flight, which drops the focus to the body; a
  // refusal brings the reader back to the name it is about.
  const field = useFocusAfterRefusal<HTMLInputElement>(refusal)
  const [submitting, setSubmitting] = useState(false)
  const submittingRef = useRef(false)
  const requestGeneration = useRef(0)
  const created = useRef<string | null>(null)
  /** Through a refusal too: the name is put right, and it is made after all. */
  const typed = useRef("")
  useLayoutEffect(() => {
    requestGeneration.current += 1
    submittingRef.current = false
    setSubmitting(false)
    if (!open) return
    created.current = null
    typed.current = ""
    // A name given up on last time, perhaps in another folder, is not the start
    // of this one.
    setName("")
    setRefusal(null)
  }, [open, workspacePath])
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
      const path = await onCreate(workspacePath, name.trim())
      await new Promise<void>(whenNoSyllableIsOpen)
      if (requestGeneration.current !== request) return
      created.current = path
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
      <DialogContent showCloseButton={!submitting} finalFocus={() => (created.current && frontEditor()?.contentDOM) || focusToReturnTo()}>
        <form onSubmit={submit}>
          <DialogHeader>
            <DialogTitle>{t("New document")}</DialogTitle>
            <DialogDescription>
              {refusal
                ? <span id={refusalId} role="alert" className="block min-w-0 break-words text-destructive [overflow-wrap:anywhere]">{refusal}</span>
                : t("Creates the file in this workspace. Type a folder in front, as in notes/today, to put it there; a missing folder is made. MDWN adds .md if you leave the extension off.")}
            </DialogDescription>
          </DialogHeader>
          <Input ref={field} {...refusedField(refusal, refusalId)} className="my-5 min-w-0" name="document-name" aria-label={t("Document name")} autoComplete="off" autoFocus disabled={submitting} value={name} onChange={(event) => { setName(event.target.value); setRefusal(null) }} placeholder="notes.md" />
          {submitting && <HeldTyping path={`${workspacePath}/${documentFileName(name.trim())}`} onRefused={onRefused} onTyped={(text) => {
            typed.current += text
            if (created.current) deliverTyping(created.current, typed.current)
          }} />}
          <DialogFooter>
            <DialogClose disabled={submitting} render={<Button type="button" variant="outline" disabled={submitting} />}>{t("Cancel")}</DialogClose>
            <Button type="submit" disabled={!name.trim() || submitting}>{submitting ? t("Creating…") : t("Create")}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
