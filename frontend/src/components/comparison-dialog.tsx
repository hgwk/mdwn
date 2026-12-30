import { useEffect, useLayoutEffect, useState } from "react"

import { loadComparison } from "@/components/comparison-pane"
import { shortenPath } from "@/lib/display-name"
import { Button } from "@/components/ui/button"
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { t } from "@/lib/i18n"

export interface ComparisonCandidate {
  path: string
  label: string
}

interface ComparisonDialogProps {
  open: boolean
  activeLabel: string
  candidates: ComparisonCandidate[]
  onOpenChange: (open: boolean) => void
  onCompare: (path: string) => void
}

/**
 * Which of the other open documents to compare the current one with.
 *
 * A dialog rather than a menu because with several tabs open the answer is a
 * choice, and with one other tab it is still worth naming what is about to be
 * put beside what - the labels here are the tab labels, which already
 * disambiguate two documents of the same name by their shortest unique path.
 */
export function ComparisonDialog(
  { open, activeLabel, candidates, onOpenChange, onCompare }: ComparisonDialogProps,
) {
  const [selected, setSelected] = useState("")

  useLayoutEffect(() => {
    setSelected(candidates[0]?.path ?? "")
  }, [open, candidates.length])

  useEffect(() => { if (open) void loadComparison() }, [open])

  const submit = (event: React.FormEvent) => {
    event.preventDefault()
    if (!candidates.some((candidate) => candidate.path === selected)) return
    onCompare(selected)
    onOpenChange(false)
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <form onSubmit={submit}>
          <DialogHeader>
            <DialogTitle>{t("Compare Documents")}</DialogTitle>
            {/* The label is a reader-supplied name. Shortened, it is still up
                to 48 glyphs with no break in it, which widened this dialog's
                content past its own frame and clipped Compare off it - the
                shape the trash prompt's title hit first. */}
            <DialogDescription className="[overflow-wrap:anywhere]">
              {candidates.length
                ? t("Choose the document to put beside “{name}”.", { name: shortenPath(activeLabel) })
                : t("Open a second document to compare this one with.")}
            </DialogDescription>
          </DialogHeader>
          <label className="my-5 grid gap-2 text-xs font-medium" htmlFor="comparison-other">
            {t("Compare With")}
            <select
              id="comparison-other"
              name="other-document"
              className="h-9 w-full min-w-0 border bg-transparent px-2 text-xs outline-none focus-visible:ring-1 focus-visible:ring-ring/50"
              disabled={!candidates.length}
              value={selected}
              onChange={(event) => setSelected(event.target.value)}
            >
              {candidates.map((candidate) => (
                <option key={candidate.path} value={candidate.path}>{candidate.label}</option>
              ))}
            </select>
          </label>
          <DialogFooter>
            <DialogClose render={<Button type="button" variant="outline" />}>{t("Cancel")}</DialogClose>
            <Button type="submit" disabled={!candidates.length}>{t("Compare")}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
