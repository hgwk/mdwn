import { X } from "lucide-react"

import { Button } from "@/components/ui/button"
import { useFocusWhileWorking } from "@/lib/field-refusal"
import { t } from "@/lib/i18n"

interface OperationAlertProps {
  message: string | null
  retryable?: boolean
  busy?: boolean
  onRetry: () => void
  onDismiss: () => void
}

export function OperationAlert({
  message, retryable = false, busy = false, onRetry, onDismiss,
}: OperationAlertProps) {
  // Disabled while the refresh runs; the button the reader pressed takes its
  // focus back rather than leaving them on the body.
  const retryList = useFocusWhileWorking<HTMLButtonElement>(busy)
  if (!message) return null
  return (
    <>
      <div aria-busy={busy || undefined} role="alert" className="flex shrink-0 flex-wrap items-center justify-end gap-x-3 gap-y-1 border-b bg-muted px-4 py-2 text-[11px] leading-5">
        <span
          aria-hidden
          data-kind={retryable ? "warning" : "error"}
          className={`size-1.5 shrink-0 ${retryable ? "bg-spine" : "bg-destructive"}`}
        />
        <span className="min-w-0 flex-1 basis-72 [overflow-wrap:anywhere]">
          {message.replace(/^Error:\s*/, "").trim()}
        </span>
        {retryable && (
          <Button ref={retryList} size="xs" variant="outline" disabled={busy} onClick={onRetry}>
            {busy ? t("Refreshing…") : t("Retry folder list")}
          </Button>
        )}
        <Button size="icon-xs" variant="ghost" aria-label={t("Dismiss action error")} disabled={busy} onClick={onDismiss}>
          <X />
        </Button>
      </div>
      {busy && <span role="status" aria-live="polite" className="sr-only">{t("Refreshing the folder list.")}</span>}
    </>
  )
}
