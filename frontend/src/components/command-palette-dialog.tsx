import { foldAll, unfoldAll } from "@codemirror/language"
import type { EditorView } from "@codemirror/view"
import { useMemo } from "react"

import { PickerDialog } from "@/components/picker-dialog"
import { formattingCommands } from "@/editor/formatting"
import { insertCallout, insertCodeBlock, insertMathBlock, insertRule, insertTable } from "@/editor/insert-blocks"
import { frontEditor } from "@/lib/front-editor"
import { insideTable, tableCommands } from "@/editor/table-edit"
import { isMac } from "@/lib/platform"
import { rankDocuments } from "@/lib/quick-open"
import { shortcutKeys, shortcuts } from "@/lib/shortcuts"
import { t } from "@/lib/i18n"

interface CommandPaletteProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Runs one of the window's commands by name. */
  onRunCommand: (command: string) => void
  /** Whether one of the window's commands has something to act on now. */
  listed: (command: string) => boolean
}

interface Item {
  id: string
  label: string
  detail?: string
  name: string
  relative: string
  run: () => void
}

const inEditor = (run: (view: EditorView) => boolean) => () => {
  const view = frontEditor()
  if (!view) return
  view.focus()
  run(view)
}

/**
 * Every command by its name, as Obsidian's command palette lists them: the
 * window's own, and the editor's for the document in front. Each shows its
 * shortcut, which is how a reader comes to know it. One that would do nothing is
 * left out, as the menus dim it: the editor's without a document, and the ones
 * for a table unless the caret is in one.
 */
export function CommandPaletteDialog({ open, onOpenChange, onRunCommand, listed }: CommandPaletteProps) {
  const items = useMemo<Item[]>(() => {
    const item = (id: string, label: string, run: () => void, keys?: string): Item => {
      // By its English name as well, which is the one in every guide.
      const said = t(label)
      return { id, label: said, detail: keys, name: said, relative: said === label ? label : `${said} ${label}`, run }
    }
    // Asked again as the palette opens and closes, which is what open is here for.
    const editor = frontEditor()
    const inText = editor ? [
      ...formattingCommands.map((entry) =>
        item(entry.command, entry.label, inEditor(entry.run), entry.key ? shortcutKeys(entry, isMac) : undefined)),
      item("fold-all", "Fold all sections", inEditor(foldAll)),
      item("unfold-all", "Unfold all sections", inEditor(unfoldAll)),
      item("insert-table", "Insert table", inEditor(insertTable)),
      item("insert-callout", "Insert callout", inEditor(insertCallout)),
      item("insert-code-block", "Insert code block", inEditor(insertCodeBlock)),
      item("insert-math-block", "Insert math block", inEditor(insertMathBlock)),
      item("insert-rule", "Insert horizontal rule", inEditor(insertRule)),
      ...(insideTable(editor.state) ? tableCommands : []).map((entry) => item(entry.command, entry.label, inEditor(entry.run))),
    ] : []
    return [
      ...shortcuts.filter((entry) => entry.command !== "command-palette" && listed(entry.command)).map((entry) =>
        item(entry.command, entry.label, () => onRunCommand(entry.command), entry.key ? shortcutKeys(entry, isMac) : undefined)),
      ...inText,
    ]
  }, [listed, onRunCommand, open])

  return (
    <PickerDialog
      open={open}
      title={t("Command Palette")}
      description={t("Type part of a command's name, then press Enter to run it.")}
      fieldLabel={t("Command")}
      placeholder={t("Run a command…")}
      listLabel={t("Commands")}
      emptyText={t("No command matches.")}
      items={items}
      // All of them: the list is short, and a command cut from it is not found.
      rank={(list, query) => rankDocuments(list, query, list.length)}
      onOpenChange={onOpenChange}
      // After the dialog has gone: a command refuses to run while one is up.
      onChoose={(item) => setTimeout(item.run)}
    />
  )
}
