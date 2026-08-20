export interface Shortcut {
  readonly command: string
  readonly label: string
  readonly key: string
  readonly shift: boolean
}

/** One table, read by both the window listener and the guide. They used to be a
    matcher and a hardcoded list side by side, so a key could be changed in one
    and quietly become a lie in the other. */
export const shortcuts: readonly Shortcut[] = [
  { command: "new-document", label: "New document", key: "n", shift: false },
  { command: "new-folder", label: "New folder", key: "n", shift: true },
  { command: "open-folder", label: "Open folder", key: "o", shift: false },
  { command: "save", label: "Save", key: "s", shift: false },
  { command: "close-tab", label: "Close tab", key: "w", shift: false },
  { command: "duplicate-document", label: "Duplicate", key: "d", shift: true },
  { command: "toggle-source", label: "Toggle source", key: "m", shift: true },
  { command: "toggle-sidebar", label: "Toggle sidebar", key: "\\", shift: false },
]

/** The listener accepted metaKey OR ctrlKey everywhere, which claims a chord on
    each platform that belongs to somebody else: on macOS Ctrl+N and Ctrl+O are
    the system's own caret movements inside a text view, and on Windows the Meta
    key is the Windows key. Only the platform's own modifier counts. */
export function commandForKey(
  event: { key: string; metaKey: boolean; ctrlKey: boolean; shiftKey: boolean },
  onMac: boolean,
): string | null {
  if (onMac ? !event.metaKey || event.ctrlKey : !event.ctrlKey || event.metaKey) return null
  const key = event.key.toLowerCase()
  // Matching the letter alone made Save answer to Shift+Meta+S as well, and
  // Close tab to Shift+Meta+W. Shift is part of the chord, not a decoration.
  const found = shortcuts.find((entry) => entry.key === key && entry.shift === event.shiftKey)
  return found ? found.command : null
}

export function shortcutKeys(shortcut: Shortcut, onMac: boolean): string {
  const key = shortcut.key === "\\" ? "\\" : shortcut.key.toUpperCase()
  if (onMac) return `${shortcut.shift ? "⇧" : ""}⌘${key}`
  return `${shortcut.shift ? "Shift+" : ""}Ctrl+${key}`
}
