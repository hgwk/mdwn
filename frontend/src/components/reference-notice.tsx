import { X } from "lucide-react"

import { Button } from "@/components/ui/button"
import { t } from "@/lib/i18n"

/** Where a reference went, which nothing else in the window shows: the pane it
    was sent to is in another app. */
export function ReferenceNotice({ notice, onDismiss }: { notice: string | null; onDismiss: () => void }) {
  return (
    <div role="status">
      {notice && (
        <div className="flex shrink-0 flex-wrap items-center justify-end gap-x-3 gap-y-1 border-b bg-muted px-4 py-2 text-[11px] leading-5">
          <span className="min-w-0 flex-1 basis-72 [overflow-wrap:anywhere]">{notice}</span>
          <Button size="icon-xs" variant="ghost" aria-label={t("Dismiss reference notice")} onClick={onDismiss}><X /></Button>
        </div>
      )}
    </div>
  )
}
