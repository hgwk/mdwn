import { isMac } from "@/lib/platform"
import { Kbd, KbdGroup } from "@/components/ui/kbd"
import { formattingShortcuts } from "@/editor/formatting"
import { type Shortcut, shortcutKeyParts, shortcuts } from "@/lib/shortcuts"

/** Read straight from the tables the window listener and the editor's keymap
    match on. This used to be a second hardcoded list, so changing a key here or
    there could leave the guide describing a chord the app no longer answers. */
export function ShortcutGuide({ visible }: { visible: boolean }) {
  if (!visible) return null
  return (
    <aside className="pointer-events-none fixed end-3 top-14 z-50 w-56 border bg-popover p-2 text-[11px] text-popover-foreground shadow-lg" aria-label="Keyboard shortcuts">
      {shortcuts.map((shortcut) => <ShortcutRow key={shortcut.command} shortcut={shortcut} />)}
      {/* The editor's own, which answer only while the caret is in a document. */}
      <p className="mt-1 border-t px-2 pb-1 pt-2 text-muted-foreground">In the editor</p>
      {formattingShortcuts.map((shortcut) => <ShortcutRow key={shortcut.command} shortcut={shortcut} />)}
    </aside>
  )
}

function ShortcutRow({ shortcut }: { shortcut: Shortcut }) {
  return (
    <div className="flex items-center justify-between px-2 py-1.5">
      <span>{shortcut.label}</span>
      <KbdGroup>
        {shortcutKeyParts(shortcut, isMac).map((part) => <Kbd key={part}>{part}</Kbd>)}
      </KbdGroup>
    </div>
  )
}
