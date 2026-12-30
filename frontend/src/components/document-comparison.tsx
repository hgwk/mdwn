import { useEffect, useRef } from "react"

import { Button } from "@/components/ui/button"
import { createComparison, type Comparison, type ComparisonSide } from "@/editor/create-comparison"
import { t } from "@/lib/i18n"

interface DocumentComparisonProps {
  left: ComparisonSide
  right: ComparisonSide
  onClose: () => void
  /** What the comparison is asking, when it asks something. */
  choice?: { label: string, busy: boolean, onChoose: () => void }
}

/** Nothing has the focus, the editor that had it being gone, or the button does
    that was pressed to compare. */
const holdsNoPlace = (focused: Element | null) =>
  !focused || focused === document.body || (focused instanceof HTMLButtonElement && !focused.closest("[role=tree]"))

/**
 * Two documents beside each other, in place of the editor.
 *
 * In place of it rather than beside it, because the window is 760px at its
 * narrowest and the sidebar takes up to 420 of them: a third column would leave
 * the two being compared about 170px each, which is not enough to read a
 * paragraph. Neither side can be edited, so nothing is lost by the editor
 * standing aside while this is up.
 */
/** Done closes rather than toggles, so the editor arriving with the focus is
    where the reader wanted to be: they closed the comparison to get back to the
    document. That is why this control does not hold on to its focus the way the
    footer's view switch has to - there is no second press of the same key to
    protect, and holding on is impossible anyway, since closing removes it. */
export function DocumentComparison({ left, right, onClose, choice }: DocumentComparisonProps) {
  const host = useRef<HTMLDivElement>(null)
  const drawn = useRef<Comparison | null>(null)

  useEffect(() => {
    const parent = host.current
    if (!parent) return
    const comparison = createComparison(parent, left, right)
    drawn.current = comparison
    // One that asks something was opened by the reader, to answer it. Any other
    // may have come from an agent, and leaves a field or the sidebar alone.
    if (choice || holdsNoPlace(document.activeElement)) parent.querySelector<HTMLElement>(".cm-mergeView")?.focus()
    return () => comparison.destroy()
  }, [left.label, right.label])

  // Not drawn again for each change: a file an agent is writing would take the
  // reader back to the top every time.
  useEffect(() => drawn.current?.update(left.content, right.content), [left.content, right.content])

  return (
    <section
      aria-label={t("Comparing {left} with {right}", { left: left.label, right: right.label })}
      className="flex min-h-0 flex-1 flex-col"
      // Escape is how every other surface here is left, and the panes are
      // read-only so nothing in them wants the key.
      onKeyDown={(event) => {
        if (event.key !== "Escape") return
        event.preventDefault()
        onClose()
      }}
    >
      {/* Which column is which, for the eye. The panes carry the same names as
          their accessible names, so both readers are told the same thing. */}
      <header className="flex shrink-0 items-center gap-1 border-b pe-2 ps-4 text-[11px] text-muted-foreground">
        {[left, right].map(({ label, gone }, side) => (
          <span key={side} className="flex min-w-0 flex-1 py-2">
            <span className="truncate" title={label}>{label}</span>
            {gone && <span className="shrink-0 whitespace-pre text-foreground"> – {t("no longer on disk")}</span>}
          </span>
        ))}
        {choice && (
          <Button variant="outline" size="xs" className="text-foreground" disabled={choice.busy} onClick={choice.onChoose}>{choice.label}</Button>
        )}
        <Button variant="ghost" size="sm" className="shrink-0 px-2" aria-label={choice ? undefined : t("Stop comparing")} onClick={onClose}>
          {choice ? t("Cancel") : t("Done")}
        </Button>
      </header>
      <div
        ref={host}
        // The merge view is as tall as the taller document; this is what gives it
        // a height to be bounded by, and its own overflow does the scrolling.
        className="mdwn-comparison min-h-0 flex-1 overflow-hidden"
      />
    </section>
  )
}
