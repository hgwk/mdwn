import type { ReactNode } from "react"

import { ComparisonPane } from "@/components/comparison-pane"
import type { useRecoveredEdits } from "@/hooks/use-recovered-edits"

interface RecoveryScreenProps {
  alert: ReactNode
  recovered: Pick<ReturnType<typeof useRecoveredEdits>, "offer" | "notice" | "comparison" | "stopComparing">
  children: ReactNode
}

/** The first screen, with edits from an earlier run offered above it. The
    folder they belong to may be the one that would not open. */
export function RecoveryScreen({ alert, recovered, children }: RecoveryScreenProps) {
  const { offer, notice, comparison, stopComparing } = recovered
  return (
    <div className="flex h-full flex-col bg-background text-foreground">
      {/* The window has no title bar of its own here, so its buttons sit where
          the first strip would be. */}
      {(offer || notice || comparison) && <div aria-hidden className="drag-region h-13 shrink-0" />}
      {alert}
      <div className="flex min-h-0 flex-1 flex-col">
        {comparison
          ? <ComparisonPane left={comparison.left} right={comparison.right} onClose={stopComparing} />
          : <div className="flex min-h-0 flex-1">{children}</div>}
      </div>
    </div>
  )
}
