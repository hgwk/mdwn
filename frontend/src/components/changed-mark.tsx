import type { MouseEvent } from "react"

import { Button } from "@/components/ui/button"
import { clearChangedDocuments, MARKED_ROWS_LIMIT, useChangedDocuments } from "@/lib/changed-documents"
import { cn } from "@/lib/utils"
import { t } from "@/lib/i18n"

/** A document another program changed. Hollow and turned, where unsaved edits
    are a filled square: the shapes differ, not only the colours. */
export function ChangedMark({ className }: { className?: string }) {
  return <span aria-hidden data-testid="changed-mark" className={cn("size-1.5 shrink-0 rotate-45 border border-current", className)} />
}

/** In place of the marks, when there are too many for them to say anything. */
export function ManyChangedDocuments() {
  const { documents } = useChangedDocuments()
  if (documents.size <= MARKED_ROWS_LIMIT) return null
  // The button goes with the marks, so its focus is handed to the tree first.
  const clear = (event: MouseEvent<HTMLButtonElement>) => {
    if (document.activeElement === event.currentTarget) document.querySelector<HTMLElement>(`[role="tree"][aria-label="${t("Workspace documents")}"] [tabindex="0"]`)?.focus()
    clearChangedDocuments()
  }
  return (
    <div className="flex shrink-0 items-center justify-between gap-2 pb-1 pe-2 ps-4 text-muted-foreground">
      <span className="flex min-w-0 items-center gap-2">
        <ChangedMark />
        <span className="truncate">{t("{count} documents changed outside", { count: documents.size })}</span>
      </span>
      <Button variant="ghost" size="xs" aria-label={t("Clear marks on changed documents")} onClick={clear}>{t("Clear")}</Button>
    </div>
  )
}
