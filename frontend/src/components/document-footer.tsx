import { Columns2, X } from "lucide-react"
import { useEffect, useState } from "react"

import { DocumentPath } from "@/components/document-path"
import { SaveIndicator } from "@/components/save-indicator"
import { Button } from "@/components/ui/button"
import { Separator } from "@/components/ui/separator"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { useSelectionCount } from "@/lib/selection-count"
import { countInPieces, countText } from "@/lib/word-count"
import { t } from "@/lib/i18n"

interface DocumentFooterProps {
  workspacePath: string
  documentPath: string
  content: string
  saveState: string
  comparable: boolean
  /** Places marked as changed by another program. */
  outsideChangeCount: number
  onCompareChanges: () => void
  onClearChanges: () => void
  onCompare: () => void
}

export function DocumentFooter(
  {
    workspacePath, documentPath, content, saveState, comparable, onCompare,
    outsideChangeCount, onCompareChanges, onClearChanges,
  }: DocumentFooterProps,
) {
  const count = useSettledCount(content, documentPath)
  const selected = useSelectionCount()

  return (
    <>
      <Separator />
      <footer className="@container flex h-10 shrink-0 items-center gap-1 pe-2 ps-4">
        <DocumentPath workspacePath={workspacePath} documentPath={documentPath} />
        <div className="ms-auto flex shrink-0 items-center gap-1">
          <span className="me-2 whitespace-nowrap text-[11px] tabular-nums text-muted-foreground @max-lg:hidden" aria-live="off">
            {selected
              ? t("{count} selected", { count: counted(selected) })
              : count && counted(count)}
          </span>
          <OutsideChanges count={outsideChangeCount} onCompare={onCompareChanges} onClear={onClearChanges} />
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
                    aria-label={t("Compare with another open document")}
                    onClick={onCompare}
                  />
                }
              >
                <Columns2 className="text-muted-foreground" />
              </TooltipTrigger>
              <TooltipContent side="top">{t("Compare documents")}</TooltipContent>
            </Tooltip>
          )}
          <SaveIndicator state={saveState} />
        </div>
      </footer>
    </>
  )
}

/** Says that another program changed the document, which the margin says only
    where it is in view: what was there, and a way to be done with the marks. */
function OutsideChanges({ count, onCompare, onClear }: { count: number; onCompare: () => void; onClear: () => void }) {
  return (
    <>
      {/* There before it has anything to say, or it would not be announced. */}
      <span role="status" className="sr-only">{count ? plural(count, t("{count} change made outside MDWN"), t("{count} changes made outside MDWN")) : ""}</span>
      {count > 0 && (
        <span className="flex items-center">
          <Tooltip>
            <TooltipTrigger
              render={
                <Button
                  variant="ghost" size="sm" className="px-2 text-[11px] tabular-nums"
                  aria-label={t("Compare with the text before the outside changes")} onClick={onCompare}
                />
              }
            >
              {plural(count, t("{count} outside change"), t("{count} outside changes"))}
            </TooltipTrigger>
            <TooltipContent side="top">{t("Compare with the text before")}</TooltipContent>
          </Tooltip>
          <Tooltip>
            <TooltipTrigger render={<Button variant="ghost" size="sm" className="px-1" aria-label={t("Clear change marks")} onClick={onClear} />}>
              <X className="text-muted-foreground" />
            </TooltipTrigger>
            <TooltipContent side="top">{t("Clear change marks")}</TooltipContent>
          </Tooltip>
        </span>
      )}
    </>
  )
}

const plural = (count: number, one: string, many: string) => t(count === 1 ? one : many, { count: count.toLocaleString() })
const counted = ({ words, characters }: { words: number; characters: number }) =>
  `${plural(words, t("{count} word"), t("{count} words"))} · ${plural(characters, t("{count} character"), t("{count} characters"))}`

/** Characters counted in one go: a millisecond or two. */
const PIECE = 60_000

/** The count, worked out once typing pauses rather than on every keystroke. It
    costs about 20ms a megabyte, more than a frame, so a long document is counted
    a piece at a time. A document that has just been opened is counted at once,
    or, when it is long, has no count until there is one. */
function useSettledCount(content: string, document: string) {
  const atOnce = () => ({ document, count: content.length > PIECE ? null : countText(content) })
  const [counted, setCounted] = useState(atOnce)
  // The footer outlives a change of tab, and the last document's count under the
  // next one's name would be wrong for as long as the pause lasts.
  let current = counted
  if (counted.document !== document) {
    current = atOnce()
    setCounted(current)
  }
  const waiting = current.count === null
  useEffect(() => {
    const counting = countInPieces(content, PIECE)
    const step = () => {
      const { done, value } = counting.next()
      if (done) setCounted({ document, count: value })
      else timer = setTimeout(step)
    }
    let timer = setTimeout(step, waiting ? 0 : 300)
    return () => clearTimeout(timer)
  }, [content, document, waiting])
  return current.count
}
