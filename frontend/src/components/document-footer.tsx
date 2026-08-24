import { Columns2, Glasses, PenLine } from "lucide-react"

import { DocumentPath } from "@/components/document-path"
import { SaveIndicator } from "@/components/save-indicator"
import { Button } from "@/components/ui/button"
import { Separator } from "@/components/ui/separator"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import type { EditorMode } from "@/hooks/use-editor-mode"
import { isMac } from "@/lib/platform"
import { shortcutKeys, shortcuts } from "@/lib/shortcuts"

const toggleSourceKeys = shortcutKeys(shortcuts.find((entry) => entry.command === "toggle-source")!, isMac)

interface DocumentFooterProps {
  workspacePath: string
  documentPath: string
  mode: EditorMode
  saveState: string
  onToggleMode: () => Promise<void>
  comparable: boolean
  onCompare: () => void
}

export function DocumentFooter(
  { workspacePath, documentPath, mode, saveState, onToggleMode, comparable, onCompare }: DocumentFooterProps,
) {
  const showPreview = mode === "source"
  const viewLabel = showPreview
    ? "Markdown source view. Show formatted preview"
    : "Formatted preview. Show Markdown source"
  return (
    <>
      <Separator />
      <footer className="flex h-10 shrink-0 items-center gap-1 pe-2 ps-4">
        <DocumentPath workspacePath={workspacePath} documentPath={documentPath} />
        <div className="ms-auto flex shrink-0 items-center gap-1">
          {/* Both marks, not one that swaps. A single icon showed only where you
              would land, so nothing said a second view existed until you pressed
              it. Two, with the one you are in carried in the foreground ink and
              the other faint, say what there is and where you are at once. */}
          <Tooltip>
            <TooltipTrigger
              render={
                <Button
                  variant="ghost"
                  size="sm"
                  className="gap-1.5 px-2"
                  aria-label={viewLabel}
                  onClick={() => void onToggleMode()}
                />
              }
            >
              <PenLine className={mode === "source" ? "text-foreground" : "text-muted-foreground/60"} />
              <Glasses className={mode === "formatted" ? "text-foreground" : "text-muted-foreground/60"} />
            </TooltipTrigger>
            <TooltipContent side="top">{showPreview ? "Formatted preview" : "Markdown source"} · {toggleSourceKeys}</TooltipContent>
          </Tooltip>
          {/* Beside the view toggle because both answer the same question - how
              am I looking at this - and hidden rather than disabled when there is
              nothing to compare with, so it never invites a press that refuses. */}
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
