import { X } from "lucide-react"

import { Button } from "@/components/ui/button"
import type { AgentNote } from "@/hooks/use-agent-notes"
import { t, tn } from "@/lib/i18n"

/** What a program says about the document under it. MDWN's own words come first
    and say where it came from, whatever the program calls itself; its words are
    text and nothing else, each kept to its own direction. */
export function AgentNoteStrip({ note, onDismiss }: { note: AgentNote | undefined; onDismiss: () => void }) {
  return (
    <div role="status">
      {note && (
        <div className="flex shrink-0 items-start gap-3 border-b bg-muted px-4 py-2 text-[11px] leading-5">
          <p className="min-w-0 flex-1 overflow-hidden [overflow-wrap:anywhere]">
            <span className="text-muted-foreground">
              {note.from ? tn("Sent with the mdwn command by “{name}”:", { name: <bdi>{note.from}</bdi> }) : t("Sent with the mdwn command:")}
            </span>{" "}
            <q><bdi>{note.text}</bdi></q>
          </p>
          <Button size="icon-xs" variant="ghost" aria-label={t("Dismiss note")} onClick={onDismiss}><X /></Button>
        </div>
      )}
    </div>
  )
}
