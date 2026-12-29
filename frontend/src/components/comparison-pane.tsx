import { useEffect, useReducer, type ComponentProps } from "react"

import type { DocumentComparison } from "@/components/document-comparison"

let Loaded: typeof DocumentComparison | null = null

/** The comparison's code, which the first screen does not need. Asked for when
    the reader is choosing what to compare with, so it is there by the time they
    have chosen. */
export async function loadComparison() {
  Loaded ??= (await import("@/components/document-comparison")).DocumentComparison
}

/** Not React's lazy and Suspense: those hold a first showing back by 300ms,
    measured, however soon the code arrives. */
export function ComparisonPane(props: ComponentProps<typeof DocumentComparison>) {
  const [, draw] = useReducer((count: number) => count + 1, 0)
  useEffect(() => { if (!Loaded) void loadComparison().then(draw) }, [])
  return Loaded && <Loaded {...props} />
}
