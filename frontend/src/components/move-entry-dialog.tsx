import { useLayoutEffect, useMemo, useRef, useState } from "react"

import { Button } from "@/components/ui/button"
import { useFocusAfterRefusal } from "@/lib/field-refusal"
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { moveEntryTargets } from "@/lib/move-entry-targets"
import type { WorkspaceEntry, WorkspaceSnapshot } from "@/types"
import { displayErrorMessage } from "@/lib/go-error-message"
import { useLastShown } from "@/lib/last-shown"
import { t } from "@/lib/i18n"

interface MoveEntryDialogProps {
  entry: WorkspaceEntry | null
  snapshot: WorkspaceSnapshot
  onOpenChange: (open: boolean) => void
  onMove: (
    path: string, targetFolder: string, sourceIdentity: string, targetIdentity: string,
  ) => Promise<void>
}

export function MoveEntryDialog({ entry, snapshot, onOpenChange, onMove }: MoveEntryDialogProps) {
  const shown = useLastShown(entry)
  const targets = useMemo(
    () => shown ? moveEntryTargets(snapshot, shown) : [],
    [shown, snapshot],
  )
  const [targetPath, setTargetPath] = useState("")
  const [refusal, setRefusal] = useState<string | null>(null)
  // Disabled while the move is in flight, which drops the focus to the body; a
  // refusal brings the reader back to the choice it is about.
  const destination = useFocusAfterRefusal<HTMLSelectElement>(refusal)
  const [submitting, setSubmitting] = useState(false)
  const submittingRef = useRef(false)
  const requestGeneration = useRef(0)

  useLayoutEffect(() => {
    requestGeneration.current += 1
    submittingRef.current = false
    setSubmitting(false)
    if (!entry) return
    setTargetPath(targets[0]?.path ?? "")
    setRefusal(null)
  }, [entry])

  useLayoutEffect(() => {
    if (submittingRef.current) return
    setTargetPath((current) => (
      targets.some((target) => target.path === current) ? current : targets[0]?.path ?? ""
    ))
  }, [targets])

  const changeOpen = (open: boolean) => {
    if (!open && submittingRef.current) return
    onOpenChange(open)
  }

  const submit = async (event: React.FormEvent) => {
    event.preventDefault()
    const target = targets.find((candidate) => candidate.path === targetPath)
    if (!entry || !target || submittingRef.current) return
    const request = ++requestGeneration.current
    const sourcePath = entry.path
    const sourceIdentity = entry.identity ?? ""
    submittingRef.current = true
    setSubmitting(true)
    try {
      setRefusal(null)
      await onMove(sourcePath, target.path, sourceIdentity, target.identity)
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

  return (
    <Dialog open={Boolean(entry)} onOpenChange={changeOpen}>
      <DialogContent showCloseButton={!submitting}>
        <form onSubmit={submit}>
          <DialogHeader>
            <DialogTitle>{t(shown?.isDir ? "Move Folder" : "Move Document")}</DialogTitle>
            <DialogDescription>
              {refusal
                ? <span role="alert" className="break-words text-destructive [overflow-wrap:anywhere]">{refusal}</span>
                : targets.length ? t("Choose a destination folder.") : t("No other destination folder is available.")}
            </DialogDescription>
          </DialogHeader>
          <label className="my-5 grid gap-2 text-xs font-medium" htmlFor="move-entry-target">
            {t("Destination Folder")}
            <select
              ref={destination}
              id="move-entry-target"
              name="target-folder"
              autoFocus
              disabled={submitting || targets.length === 0}
              value={targetPath}
              onChange={(event) => { setTargetPath(event.target.value); setRefusal(null) }}
              className="h-8 min-w-0 border border-input bg-background px-2 text-foreground outline-none focus-visible:border-ring focus-visible:ring-1 focus-visible:ring-ring/50"
            >
              {targets.map((target) => (
                <option key={target.path} value={target.path}>{target.label}</option>
              ))}
            </select>
          </label>
          <DialogFooter>
            <DialogClose disabled={submitting} render={<Button type="button" variant="outline" disabled={submitting} />}>{t("Cancel")}</DialogClose>
            <Button type="submit" disabled={!targetPath || submitting}>
              {submitting ? t("Moving…") : t("Move")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
