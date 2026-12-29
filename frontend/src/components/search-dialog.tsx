import { useEffect, useMemo, useRef, useState } from "react"

import { SearchWorkspace } from "../../wailsjs/go/main/App"
import type { workspace } from "../../wailsjs/go/models"
import { PickerDialog } from "@/components/picker-dialog"
import { onSearchOptionKey, SearchOptionToggles } from "@/components/search-options"
import { shortenPath } from "@/lib/display-name"
import { displayErrorMessage } from "@/lib/go-error-message"
import { markedText, type MatchOptions } from "@/lib/marked-text"

interface SearchDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  onChoose: (path: string, line: number) => void
  finalFocus?: () => HTMLElement | null
  /** The words selected in the document, to look for instead of the last search. */
  selectedWords?: () => string
}

interface Asked { words: string; options: MatchOptions }

/** What a search found, or why it could not look. */
type Answer = Pick<workspace.SearchResult, "matches" | "complete" | "notDownloaded"> & { asked: Asked; failure?: string }

type Found = { id: string; label: string; detail: string; path: string; line: number }

/** How long typing has to pause before the workspace is searched. The search
    reads every document, so it is not run on every keystroke. */
const SEARCH_PAUSE = 200

/** The words, anywhere in the workspace: each line that holds them, with the
    document and line it is on. Choosing one opens the document at that line. */
export function SearchDialog({ open, onOpenChange, onChoose, finalFocus, selectedWords }: SearchDialogProps) {
  const [query, setQuery] = useState("")
  const [options, setOptions] = useState<MatchOptions>({ matchCase: false, wholeWord: false })
  const [answer, setAnswer] = useState<Answer | null>(null)
  // Only the latest search may answer: an earlier, slower one landing after it
  // would put results for words no longer in the field.
  const latest = useRef(0)
  const words = query.trim()
  const asked = useMemo<Asked>(() => ({ words, options }), [words, options])
  // The results before stay on screen while the next search runs, so the list
  // does not blink at every letter; until it answers they are not for what
  // is asked now.
  const pending = words !== "" && answer?.asked !== asked

  useEffect(() => {
    const ask = ++latest.current
    if (!open || !asked.words) {
      setAnswer(null)
      return
    }
    const timer = setTimeout(() => {
      SearchWorkspace(asked.words, asked.options)
        .then(({ matches, complete, notDownloaded }): Answer => ({ asked, matches, complete, notDownloaded }))
        .catch((cause): Answer => ({ asked, matches: [], complete: true, notDownloaded: 0, failure: displayErrorMessage(cause) }))
        .then((next) => { if (ask === latest.current) setAnswer(next) })
    }, SEARCH_PAUSE)
    return () => clearTimeout(timer)
  }, [open, asked])

  const items = useMemo<Found[]>(() => (answer?.matches ?? []).map((match) => ({
    id: `${match.path}:${match.line}`,
    label: match.text,
    detail: `${shortenPath(match.relative)} · line ${match.line}`,
    path: match.path,
    line: match.line,
  })), [answer])

  // Without this, words that are in such a document would seem to be nowhere.
  const passedOver = notDownloadedNote(answer?.notDownloaded)
  const nothing = answer?.complete === false ? "Not every document was searched. None so far holds that."
    : passedOver ? "No document searched holds that." : "No document holds that."

  return (
    <PickerDialog
      open={open}
      title="Search in Files"
      description="Type words to find in every document, then press Enter to open the one chosen at that line."
      fieldLabel="Search in files"
      placeholder="Search in files…"
      listLabel="Matching lines"
      emptyText={!words ? "Type to search every document." : pending ? "Searching…" : answer?.failure
        ?? joined(nothing, passedOver)}
      note={joined(answer?.complete === false && `Showing the first ${items.length} matches.`, passedOver)}
      items={items}
      pending={pending}
      rank={keepOrder}
      renderLabel={(item) => answer ? markedText(item.label, answer.asked.words, answer.asked.options) : item.label}
      // The last search, kept for this window's life: going through results is
      // opening one and coming back for the next.
      initialQuery={() => selectedWords?.() || query}
      fieldActions={<SearchOptionToggles options={options} onChange={setOptions} />}
      onKeyDown={(event) => onSearchOptionKey(event, options, setOptions)}
      onQueryChange={setQuery}
      onOpenChange={onOpenChange}
      onChoose={(item) => onChoose(item.path, item.line)}
      finalFocus={finalFocus}
    />
  )
}

function notDownloadedNote(count = 0) {
  if (!count) return ""
  return count === 1 ? "1 document not downloaded was not searched." : `${count} documents not downloaded were not searched.`
}

const joined = (...sentences: (string | false)[]) => sentences.filter(Boolean).join(" ")

// The backend has already chosen and ordered them.
const keepOrder = (items: readonly Found[]) => [...items]
