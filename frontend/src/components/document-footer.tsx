import { Columns2 } from "lucide-react"
import { useEffect, useState } from "react"

import { DocumentPath } from "@/components/document-path"
import { SaveIndicator } from "@/components/save-indicator"
import { Button } from "@/components/ui/button"
import { Separator } from "@/components/ui/separator"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { useSelectionCount } from "@/lib/selection-count"
import { countText } from "@/lib/word-count"

interface DocumentFooterProps {
  workspacePath: string
  documentPath: string
  content: string
  saveState: string
  comparable: boolean
  onCompare: () => void
}

export function DocumentFooter(
  { workspacePath, documentPath, content, saveState, comparable, onCompare }: DocumentFooterProps,
) {
  const count = useSettledCount(content, documentPath)
  const selected = useSelectionCount()

  return (
    <>
      <Separator />
      <footer className="flex h-10 shrink-0 items-center gap-1 pe-2 ps-4">
        <DocumentPath workspacePath={workspacePath} documentPath={documentPath} />
        <div className="ms-auto flex shrink-0 items-center gap-1">
          <span className="me-2 whitespace-nowrap text-[11px] tabular-nums text-muted-foreground max-sm:hidden" aria-live="off">
            {selected
              ? `${plural(selected.words, "word")} · ${plural(selected.characters, "character")} selected`
              : `${plural(count.words, "word")} · ${plural(count.characters, "character")}`}
          </span>
          {/* Hidden rather than disabled when there is nothing to compare with,
              so it never invites a press that refuses. */}
          {comparable && (
            <Tooltip>
              <TooltipTrigger
                render={
                  <Button
                    variant="ghost"
                    size="sm"
                    className="px-2"
                    aria-label="Compare with another open document"
                    onClick={onCompare}
                  />
                }
              >
                <Columns2 className="text-muted-foreground" />
              </TooltipTrigger>
              <TooltipContent side="top">Compare documents</TooltipContent>
            </Tooltip>
          )}
          <SaveIndicator state={saveState} />
        </div>
      </footer>
    </>
  )
}

function plural(count: number, noun: string): string {
  return `${count.toLocaleString()} ${noun}${count === 1 ? "" : "s"}`
}

/** The count, worked out once typing pauses rather than on every keystroke. It
    costs about 20ms a megabyte and runs in one piece, so a deferred render did
    not help: on a large file each keystroke still paid for a count it then threw
    away. A document that has just been opened is counted at once. */
function useSettledCount(content: string, document: string) {
  const [counted, setCounted] = useState(() => ({ document, count: countText(content) }))
  // The footer outlives a change of tab, and the last document's count under the
  // next one's name would be wrong for as long as the pause lasts.
  let current = counted
  if (counted.document !== document) {
    current = { document, count: countText(content) }
    setCounted(current)
  }
  useEffect(() => {
    const timer = setTimeout(() => setCounted({ document, count: countText(content) }), 300)
    return () => clearTimeout(timer)
  }, [content, document])
  return current.count
}
