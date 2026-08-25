import { useEffect, useRef } from "react"

import { Button } from "@/components/ui/button"
import { createComparison, type ComparisonSide } from "@/editor/create-comparison"

interface DocumentComparisonProps {
  left: ComparisonSide
  right: ComparisonSide
  onClose: () => void
}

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
export function DocumentComparison({ left, right, onClose }: DocumentComparisonProps) {
  const host = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const parent = host.current
    if (!parent) return
    const comparison = createComparison(parent, left, right)
    return () => comparison.destroy()
  }, [left.label, left.content, right.label, right.content])

  return (
    <section aria-label={`Comparing ${left.label} with ${right.label}`} className="flex min-h-0 flex-1 flex-col">
      {/* Which column is which, for the eye. The panes carry the same names as
          their accessible names, so both readers are told the same thing. */}
      <header className="flex shrink-0 items-center gap-1 border-b pe-2 ps-4 text-[11px] text-muted-foreground">
        <span className="min-w-0 flex-1 truncate py-2" title={left.label}>{left.label}</span>
        <span className="min-w-0 flex-1 truncate py-2" title={right.label}>{right.label}</span>
        <Button variant="ghost" size="sm" className="shrink-0 px-2" aria-label="Stop comparing" onClick={onClose}>
          Done
        </Button>
      </header>
      <div
        ref={host}
        // The merge view is as tall as the taller document; this is what gives it
        // a height to be bounded by, and its own overflow does the scrolling.
        className="mdwn-comparison min-h-0 flex-1 overflow-hidden"
        // Escape is how every other surface here is left, and the panes are
        // read-only so nothing in them wants the key.
        onKeyDown={(event) => {
          if (event.key !== "Escape") return
          event.preventDefault()
          onClose()
        }}
      />
    </section>
  )
}
