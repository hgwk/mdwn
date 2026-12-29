import { CommandPaletteDialog } from "@/components/command-palette-dialog"
import { HeadingJumpDialog } from "@/components/heading-jump-dialog"
import { QuickOpenDialog } from "@/components/quick-open-dialog"
import { TerminalPaneDialog } from "@/components/terminal-pane-dialog"
import { SearchDialog } from "@/components/search-dialog"
import { DOCUMENT_PANEL_ID } from "@/components/tab-bar"
import type { usePickers } from "@/hooks/use-pickers"
import { useRecentDocuments } from "@/hooks/use-recent-documents"
import { selectedWords } from "@/lib/front-editor"
import { holdRevealFor, requestRevealLine } from "@/lib/reveal-line"
import type { WorkspaceEntry } from "@/types"
import type { terminal } from "../../wailsjs/go/models"

interface WorkspacePickersProps {
  pickers: ReturnType<typeof usePickers>
  entries: readonly WorkspaceEntry[]
  activePath: string | null
  onOpenDocument: (path: string) => Promise<void>
  /** The open document's text, or null when none is open. */
  content: string | null
  /** Runs one of the window's commands, for the command palette. */
  onRunCommand: (command: string) => void
  commandListed: (command: string) => boolean
  /** The terminal panes a reference can be sent to. */
  panes: readonly terminal.Pane[]
  onChoosePane: (pane: terminal.Pane) => void
}

/** Back to the text, where the caret now is, rather than to whatever held the
    focus before the dialog. */
const theText = () => document.querySelector<HTMLElement>(`#${DOCUMENT_PANEL_ID} .cm-content`)

/** The choose-by-typing dialogs: a document by name, a heading in the document
    in front of the reader, and a line anywhere in the workspace. */
export function WorkspacePickers({ pickers, entries, activePath, onOpenDocument, content, onRunCommand, commandListed, panes, onChoosePane }: WorkspacePickersProps) {
  const recent = useRecentDocuments(activePath)
  const openAtLine = (path: string, line: number) => {
    if (path === activePath) {
      requestRevealLine(line)
      return
    }
    holdRevealFor(path, line)
    void onOpenDocument(path)
  }

  return (
    <>
      <QuickOpenDialog
        open={pickers.open.quickOpen}
        entries={entries}
        recent={recent}
        onOpenChange={pickers.change("quickOpen")}
        onOpen={(path) => void onOpenDocument(path)}
      />
      <HeadingJumpDialog
        open={pickers.open.goingToHeading && content !== null}
        content={content ?? ""}
        onOpenChange={pickers.change("goingToHeading")}
        onJump={requestRevealLine}
        finalFocus={theText}
      />
      <CommandPaletteDialog open={pickers.open.commands} onOpenChange={pickers.change("commands")} onRunCommand={onRunCommand} listed={commandListed} />
      <TerminalPaneDialog open={pickers.open.sendingReference} panes={panes} onOpenChange={pickers.change("sendingReference")} onChoose={onChoosePane} finalFocus={theText} />
      <SearchDialog
        open={pickers.open.searching}
        onOpenChange={pickers.change("searching")}
        onChoose={openAtLine}
        selectedWords={selectedWords}
        finalFocus={theText}
      />
    </>
  )
}
