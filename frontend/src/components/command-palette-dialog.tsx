import { foldAll, unfoldAll } from "@codemirror/language"
import { EditorView } from "@codemirror/view"
import { useMemo } from "react"

import { PickerDialog } from "@/components/picker-dialog"
import { DOCUMENT_PANEL_ID } from "@/components/tab-bar"
import { editorFormattingCommands } from "@/editor/formatting"
import { insertCallout, insertCodeBlock, insertMathBlock, insertRule, insertTable } from "@/editor/insert-blocks"
import { isMac } from "@/lib/platform"
import { rankDocuments } from "@/lib/quick-open"
import { shortcutKeys, shortcuts } from "@/lib/shortcuts"

interface CommandPaletteProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Runs one of the window's commands by name. */
  onRunCommand: (command: string) => void
}

interface Item {
  id: string
  label: string
  detail?: string
  name: string
  relative: string
  run: () => void
}

/** The editor in front of the reader, for the commands that act on its text. */
const theEditor = () => {
  const element = document.querySelector<HTMLElement>(`#${DOCUMENT_PANEL_ID} .cm-editor`)
  return element ? EditorView.findFromDOM(element) : null
}

const inEditor = (run: (view: EditorView) => boolean) => () => {
  const view = theEditor()
  if (!view) return
  view.focus()
  run(view)
}

/**
 * Every command by its name, as Obsidian's command palette lists them: the
 * window's own, and the editor's for the document in front. Each shows its
 * shortcut, which is how a reader comes to know it.
 */
export function CommandPaletteDialog({ open, onOpenChange, onRunCommand }: CommandPaletteProps) {
  const items = useMemo<Item[]>(() => {
    const listed = (id: string, label: string, run: () => void, keys?: string): Item =>
      ({ id, label, detail: keys, name: label, relative: label, run })
    return [
      ...shortcuts.filter((entry) => entry.command !== "command-palette").map((entry) =>
        listed(entry.command, entry.label, () => onRunCommand(entry.command), shortcutKeys(entry, isMac))),
      ...editorFormattingCommands.map((entry) =>
        listed(entry.command, entry.label, inEditor(entry.run), shortcutKeys(entry, isMac))),
      listed("fold-all", "Fold all sections", inEditor(foldAll)),
      listed("unfold-all", "Unfold all sections", inEditor(unfoldAll)),
      listed("insert-table", "Insert table", inEditor(insertTable)),
      listed("insert-callout", "Insert callout", inEditor(insertCallout)),
      listed("insert-code-block", "Insert code block", inEditor(insertCodeBlock)),
      listed("insert-math-block", "Insert math block", inEditor(insertMathBlock)),
      listed("insert-rule", "Insert horizontal rule", inEditor(insertRule)),
    ]
  }, [onRunCommand])

  return (
    <PickerDialog
      open={open}
      title="Command Palette"
      description="Type part of a command's name, then press Enter to run it."
      fieldLabel="Command"
      placeholder="Run a command…"
      listLabel="Commands"
      emptyText="No command matches."
      items={items}
      rank={(list, query) => rankDocuments(list, query)}
      onOpenChange={onOpenChange}
      // After the dialog has gone: a command refuses to run while one is up.
      onChoose={(item) => setTimeout(item.run)}
    />
  )
}
