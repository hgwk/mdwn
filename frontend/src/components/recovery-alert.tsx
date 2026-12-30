import { X } from "lucide-react"
import type { ReactNode } from "react"

import { Button } from "@/components/ui/button"
import type { useRecoveredEdits } from "@/hooks/use-recovered-edits"
import { shortenName, shortenPath } from "@/lib/display-name"
import { t } from "@/lib/i18n"

interface RecoveryAlertProps {
  recovered: Pick<ReturnType<typeof useRecoveredEdits>,
    "offer" | "notice" | "dismissNotice" | "compare" | "restore" | "discard" | "later">
  /** Why a copy of an edit held in this window could not be kept. */
  failure: string | null
  onDismissFailure: () => void
  /** An answer takes the button just pressed out of the page, and the focus
      with it; the caller hands it back to the document. */
  onDismissed: () => void
}

/** Texts an earlier run held that were not on disk, offered one at a time, and what went
    wrong with the copies that hold them. */
export function RecoveryAlert({ recovered, failure, onDismissFailure, onDismissed }: RecoveryAlertProps) {
  const { offer, notice } = recovered
  const dismiss = (label: string, action: () => void) => (
    <Button size="icon-xs" variant="ghost" aria-label={label} onClick={() => { onDismissed(); action() }}><X /></Button>
  )
  return (
    <>
      {offer && (
        <Strip>
          <span className="min-w-0 flex-1 basis-72 [overflow-wrap:anywhere]">
            {t("The text of “{name}” in “{folder}” from {time} was not on disk when MDWN closed.", {
              name: shortenPath(offer.label), folder: shortenName(offer.folder), time: when(offer.savedAt),
            })}
            {offer.total > 1 && ` ${t("{count} more after this one.", { count: offer.total - 1 })}`}
            {offer.refusal && <span className="block text-muted-foreground">{offer.refusal}</span>}
          </span>
          <Button size="xs" variant="outline" disabled={offer.busy} onClick={() => void recovered.compare()}>{t("Compare")}</Button>
          <Button size="xs" variant="outline" disabled={offer.busy} onClick={() => void recovered.restore().then(onDismissed)}>{t("Restore")}</Button>
          {/* The next copy's button takes this one's place, so the second half
              of a double click would discard a text not yet seen. */}
          <Button size="xs" variant="outline" disabled={offer.busy} onClick={(event) => {
            if (event.detail < 2) void recovered.discard().then(onDismissed)
          }}>{t("Discard")}</Button>
          <Button size="icon-xs" variant="ghost" aria-label={t("Ask again next time")} title={t("Ask again next time")} disabled={offer.busy} onClick={() => { onDismissed(); recovered.later() }}><X /></Button>
        </Strip>
      )}
      {notice && <Strip><Words>{notice}</Words>{dismiss(t("Dismiss recovery notice"), recovered.dismissNotice)}</Strip>}
      {failure && <Strip><Words>{failure}</Words>{dismiss(t("Dismiss recovery copy failure"), onDismissFailure)}</Strip>}
    </>
  )
}

function Strip({ children }: { children: ReactNode }) {
  return (
    <div role="alert" className="flex shrink-0 flex-wrap items-center justify-end gap-x-3 gap-y-1 border-b bg-muted px-4 py-2 text-[11px] leading-5">
      <span aria-hidden className="size-1.5 shrink-0 bg-spine" />
      {children}
    </div>
  )
}

const Words = ({ children }: { children: ReactNode }) => (
  <span className="min-w-0 flex-1 basis-72 [overflow-wrap:anywhere]">{children}</span>
)

const when = (savedAt: number) => new Date(savedAt).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })
