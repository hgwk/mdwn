import { isMac } from "@/lib/platform"
import { Kbd, KbdGroup } from "@/components/ui/kbd"
import { formattingShortcuts } from "@/editor/formatting"
import { type Shortcut, shortcutKeyParts, shortcuts } from "@/lib/shortcuts"
import { t } from "@/lib/i18n"

/** Read straight from the tables the window listener and the editor's keymap
    match on. This used to be a second hardcoded list, so changing a key here or
    there could leave the guide describing a chord the app no longer answers.
    In columns: in one, it was half as tall again as the window it opens in. */
export function ShortcutGuide({ visible }: { visible: boolean }) {
  if (!visible) return null
  return (
    <aside className="pointer-events-none fixed end-3 top-14 z-50 max-h-[calc(100%-4rem)] w-[44rem] max-w-[calc(100%-1.5rem)] columns-3 gap-3 overflow-hidden border bg-popover p-2 text-[11px] text-popover-foreground shadow-lg" aria-label={t("Keyboard shortcuts")}>
      {shortcuts.filter((shortcut) => shortcut.key).map((shortcut) => <ShortcutRow key={shortcut.command} shortcut={shortcut} />)}
      {/* The editor's own, which answer only while the caret is in a document. */}
      <p className="break-after-avoid px-2 pb-0.5 pt-2 text-muted-foreground">{t("In the editor")}</p>
      {formattingShortcuts.map((shortcut) => <ShortcutRow key={shortcut.command} shortcut={shortcut} />)}
    </aside>
  )
}

function ShortcutRow({ shortcut }: { shortcut: Shortcut }) {
  return (
    <div className="flex items-center justify-between gap-2 break-inside-avoid px-2 py-0.5">
      <span>{t(shortcut.label)}</span>
      <KbdGroup>
        {shortcutKeyParts(shortcut, isMac).map((part) => <Kbd key={part}>{part}</Kbd>)}
      </KbdGroup>
    </div>
  )
}
