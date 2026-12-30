import { useEffect, useState } from "react"

import { pathName } from "@/lib/remap-path"
import { t } from "@/lib/i18n"

/** Most documents are there before this, and a notice would only flicker. */
const SLOW_MS = 500

/** Which document is on its way, over the foot of the one still in front - or
    what else is being done with one that takes its time. */
export function OpeningNotice({ path, doing = t("Opening"), after = SLOW_MS }: { path: string | null; doing?: string; after?: number }) {
  const [slow, setSlow] = useState<string | null>(null)
  useEffect(() => {
    if (!path) return
    const timer = window.setTimeout(() => setSlow(path), after)
    return () => {
      window.clearTimeout(timer)
      setSlow(null)
    }
  }, [after, path])

  return (
    <div role="status" className="pointer-events-none absolute inset-x-0 bottom-10 z-10 flex justify-center px-6">
      {path && slow === path && (
        <span className="max-w-full truncate rounded-md border bg-muted px-3 py-1 text-[11px] leading-5">
          {doing} <bdi>{pathName(path)}</bdi>…
        </span>
      )}
    </div>
  )
}
