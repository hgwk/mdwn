import { useLayoutEffect, useRef, useState, useId } from "react"

import { ShowCharacterPalette } from "../../wailsjs/go/main/App"
import { Button } from "@/components/ui/button"
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { lastGrapheme } from "@/lib/grapheme"
import type { WorkspaceEntry } from "@/types"
import { displayErrorMessage } from "@/lib/go-error-message"
import { refusedField } from "@/lib/field-refusal"

/** One character, chosen from the palette this platform already has.
 *
 *  A list of a dozen presets was the first answer and the wrong one: the system's
 *  own emoji palette is what a reader here already knows, and it holds everything.
 *  It types into whatever has keyboard focus rather than handing a value back, so
 *  the field below is focused first and then the palette is asked for. Control +
 *  Command + Space opens it too, which is why the hint says so rather than
 *  offering a button for it. */
export function SetIconDialog({
  entry, onOpenChange, onSet,
}: {
  entry: WorkspaceEntry | null
  onOpenChange: (open: boolean) => void
  onSet: (path: string, icon: string, expectedIdentity: string) => Promise<void>
}) {
  const [icon, setIcon] = useState("")
  const [refusal, setRefusal] = useState<string | null>(null)
  const refusalId = useId()
  const [submitting, setSubmitting] = useState(false)
  const submittingRef = useRef(false)
  const requestGeneration = useRef(0)

  useLayoutEffect(() => {
    if (!entry) return
    requestGeneration.current += 1
    submittingRef.current = false
    setSubmitting(false)
    setIcon("")
    setRefusal(null)
    // After the field has taken focus, so the pick lands in it.
    const opening = window.setTimeout(() => void ShowCharacterPalette(), 120)
    return () => window.clearTimeout(opening)
  }, [entry])

  const submit = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!entry || !icon.trim() || submittingRef.current) return
    const request = ++requestGeneration.current
    submittingRef.current = true
    setSubmitting(true)
    try {
      await onSet(entry.path, icon.trim(), entry.identity ?? "")
      if (requestGeneration.current === request) onOpenChange(false)
    } catch (cause) {
      if (requestGeneration.current === request) {
        setRefusal(displayErrorMessage(cause))
      }
    } finally {
      if (requestGeneration.current === request) {
        submittingRef.current = false
        setSubmitting(false)
      }
    }
  }

  const changeOpen = (open: boolean) => {
    if (!open && submittingRef.current) return
    onOpenChange(open)
  }

  return (
    <Dialog open={Boolean(entry)} onOpenChange={changeOpen}>
      <DialogContent showCloseButton={!submitting}>
        <form onSubmit={submit}>
          <DialogHeader>
            <DialogTitle>Set icon</DialogTitle>
            <DialogDescription>
              {refusal
                ? <span id={refusalId} role="alert" className="block min-w-0 break-words text-destructive [overflow-wrap:anywhere]">{refusal}</span>
                : <>The character becomes this folder's icon. Press <kbd className="font-sans">⌃⌘Space</kbd> for the palette.</>}
            </DialogDescription>
          </DialogHeader>
          <Input
            className="my-5 min-w-0 text-center text-2xl"
            aria-label="Icon character"
            name="folder-icon"
            autoComplete="off"
            autoFocus
            value={icon}
            disabled={submitting}
            onChange={(event) => { setIcon(lastGrapheme(event.target.value)); setRefusal(null) }}
            placeholder="🙂"
          />
          <DialogFooter>
            <DialogClose disabled={submitting} render={<Button type="button" variant="outline" disabled={submitting} />}>Cancel</DialogClose>
            <Button type="submit" disabled={!icon.trim() || submitting}>{submitting ? "Setting…" : "Set"}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
