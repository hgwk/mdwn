import { cn } from "@/lib/utils"

/** The same marker that flags the active document reports whether that document
    has reached disk. Every state is a filled square, because an outlined one
    reads as a missing glyph. It used to terminate the window bar, where a
    leading rule separated it from the tabs; in the document footer it is grouped
    with the view toggle, so that rule would divide things that belong together. */
export function SaveIndicator({ state }: { state: string }) {
  const failed = state === "Save failed"
  const saving = state === "Saving…"
  const edited = state === "Edited"
  return (
    <span
      aria-live="polite"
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
      {state}
    </span>
  )
}
