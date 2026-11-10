import { useEffect, useMemo, useRef, useState } from "react"

import { SearchWorkspace } from "../../wailsjs/go/main/App"
import type { workspace } from "../../wailsjs/go/models"
import { PickerDialog } from "@/components/picker-dialog"
import { shortenPath } from "@/lib/display-name"

interface SearchDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  onChoose: (path: string, line: number) => void
  finalFocus?: () => HTMLElement | null
}

type Found = { id: string; label: string; detail: string; path: string; line: number }

/** How long typing has to pause before the workspace is searched. The search
    holds the lock saves wait on, so it is not run on every keystroke. */
const SEARCH_PAUSE = 200

/** The words, anywhere in the workspace: each line that holds them, with the
    document and line it is on. Choosing one opens the document at that line. */
export function SearchDialog({ open, onOpenChange, onChoose, finalFocus }: SearchDialogProps) {
  const [query, setQuery] = useState("")
  const [result, setResult] = useState<Pick<workspace.SearchResult, "matches" | "complete"> | null>(null)
  const [searching, setSearching] = useState(false)
  // Only the latest search may answer: an earlier, slower one landing after it
  // would put results for words no longer in the field.
  const latest = useRef(0)

  useEffect(() => {
    const ask = ++latest.current
    if (!open || !query.trim()) {
      setResult(null)
      setSearching(false)
      return
    }
    setSearching(true)
    const timer = setTimeout(() => {
      SearchWorkspace(query)
        .then((found) => { if (ask === latest.current) setResult(found) })
        .catch(() => { if (ask === latest.current) setResult({ matches: [], complete: true }) })
        .finally(() => { if (ask === latest.current) setSearching(false) })
    }, SEARCH_PAUSE)
    return () => clearTimeout(timer)
  }, [open, query])

  const items = useMemo<Found[]>(() => (result?.matches ?? []).map((match) => ({
    id: `${match.path}:${match.line}`,
    label: match.text,
    detail: `${shortenPath(match.relative)} · line ${match.line}`,
    path: match.path,
    line: match.line,
  })), [result])

  return (
    <PickerDialog
      open={open}
      title="Search in Files"
      description="Type words to find in every document, then press Enter to open the one chosen at that line."
      fieldLabel="Search in files"
      placeholder="Search in files…"
      listLabel="Matching lines"
      emptyText={!query.trim() ? "Type to search every document." : searching ? "Searching…" : "No document holds that."}
      note={result && !result.complete ? `Showing the first ${items.length} matches.` : undefined}
      items={items}
      rank={keepOrder}
      onQueryChange={setQuery}
      onOpenChange={onOpenChange}
      onChoose={(item) => onChoose(item.path, item.line)}
      finalFocus={finalFocus}
    />
  )
}

// The backend has already chosen and ordered them.
const keepOrder = (items: readonly Found[]) => [...items]
