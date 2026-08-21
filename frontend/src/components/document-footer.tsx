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
}

export function DocumentFooter({ workspacePath, documentPath, mode, saveState, onToggleMode }: DocumentFooterProps) {
  const showPreview = mode === "source"
  return (
    <>
      <Separator />
      <footer className="flex h-10 shrink-0 items-center gap-1 pe-2 ps-4">
        <DocumentPath workspacePath={workspacePath} documentPath={documentPath} />
        <div className="ms-auto flex shrink-0 items-center gap-1">
          {/* Both names, not one icon that swaps. A single control showed only
              where you would land, so there was nothing to say a second view
              existed until you pressed it. Two words, the one you are in carried
              in the foreground ink and the other muted, say what there is and
              where you are at the same time. */}
          <Tooltip>
            <TooltipTrigger
              render={
                <Button
                  variant="ghost"
                  size="sm"
                  className="gap-2 px-2 text-[11px] font-normal"
                  aria-label={showPreview ? "Show formatted preview" : "Show Markdown source"}
                  onClick={() => void onToggleMode()}
                />
              }
            >
              <span className={mode === "source" ? "text-foreground" : "text-muted-foreground"}>Source</span>
              <span aria-hidden className="text-muted-foreground/40">/</span>
              <span className={mode === "formatted" ? "text-foreground" : "text-muted-foreground"}>Preview</span>
            </TooltipTrigger>
            <TooltipContent side="top">{showPreview ? "Formatted preview" : "Markdown source"} · {toggleSourceKeys}</TooltipContent>
          </Tooltip>
          <SaveIndicator state={saveState} />
        </div>
      </footer>
    </>
  )
}
