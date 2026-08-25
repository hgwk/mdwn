import shortcutManifest from "@/lib/shortcuts.json"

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
  ...shortcutManifest,
]

/** The listener accepted metaKey OR ctrlKey everywhere, which claims a chord on
    each platform that belongs to somebody else: on macOS Ctrl+N and Ctrl+O are
    the system's own caret movements inside a text view, and on Windows the Meta
    key is the Windows key. Only the platform's own modifier counts. */
export function commandForKey(
  event: { key: string; metaKey: boolean; ctrlKey: boolean; shiftKey: boolean; altKey?: boolean; repeat?: boolean },
  onMac: boolean,
): string | null {
  if (event.altKey || event.repeat) return null
  if (onMac ? !event.metaKey || event.ctrlKey : !event.ctrlKey || event.metaKey) return null
  const key = event.key.toLowerCase()
  // Matching the letter alone made Save answer to Shift+Meta+S as well, and
  // Close tab to Shift+Meta+W. Shift is part of the chord, not a decoration.
  const found = shortcuts.find((entry) => entry.key === key && entry.shift === event.shiftKey)
  return found ? found.command : null
}

/** The chord as separate keys, for drawing one key per cap. Kept beside the
    single string, which is still what a tooltip or a sentence wants. */
export function shortcutKeyParts(shortcut: Shortcut, onMac: boolean): string[] {
  const key = shortcut.key === "\\" ? "\\" : shortcut.key.toUpperCase()
  if (onMac) return [...(shortcut.shift ? ["⇧"] : []), "⌘", key]
  return [...(shortcut.shift ? ["Shift"] : []), "Ctrl", key]
}

export function shortcutKeys(shortcut: Shortcut, onMac: boolean): string {
  const key = shortcut.key === "\\" ? "\\" : shortcut.key.toUpperCase()
  if (onMac) return `${shortcut.shift ? "⇧" : ""}⌘${key}`
  return `${shortcut.shift ? "Shift+" : ""}Ctrl+${key}`
}
