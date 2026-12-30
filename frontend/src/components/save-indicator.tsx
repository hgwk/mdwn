import { cn } from "@/lib/utils"
import { t } from "@/lib/i18n"

/** The same marker that flags the active document reports whether that document
    has reached disk. Every state is a filled square, because an outlined one
    reads as a missing glyph. It used to terminate the window bar, where a
    leading rule separated it from the tabs; in the document footer it is grouped
    with the view toggle, so that rule would divide things that belong together. */
export function SaveIndicator({ state }: { state: string }) {
  const failed = state === "Save failed" || state === "Not on disk"
  const saving = state === "Saving…"
  const edited = state === "Edited"
  // Reports, does not announce. It was a polite live region from the first
  // commit, which meant it spoke on every autosave cycle - "Edited", then
  // "Saved", twice every few seconds about something the reader had just done
  // and could read whenever they wanted. And it spoke again about failures the
  // alert strip had already announced assertively, with the sentence and the two
  // ways out; this only added "Save failed" after it. The text stays here to be
  // read.
  return (
    <span
      className={cn(
        "flex shrink-0 items-center gap-2 ps-2 pe-2 text-[11px]",
        failed ? "text-destructive" : "text-muted-foreground",
      )}
    >
      <span
        aria-hidden
        className={cn(
          "size-1.5 shrink-0",
          failed && "bg-destructive",
          saving && "animate-pulse bg-foreground",
          edited && "bg-foreground",
          !failed && !saving && !edited && "bg-muted-foreground/45",
        )}
      />
      {t(state)}
    </span>
  )
}
