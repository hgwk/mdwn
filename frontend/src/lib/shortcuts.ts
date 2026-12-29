import shortcutManifest from "@/lib/shortcuts.json"

export interface Shortcut {
  readonly command: string
  readonly label: string
  /** Empty for a command that is on a menu and has no key. */
  readonly key: string
  readonly shift: boolean
  /** Option on the Mac, Alt elsewhere. */
  readonly alt?: boolean
}

/** One table, read by both the window listener and the guide. They used to be a
    matcher and a hardcoded list side by side, so a key could be changed in one
    and quietly become a lie in the other. */
export const shortcuts: readonly Shortcut[] = shortcutManifest.filter((entry) => entry.nativeMenu !== "Format")

/** The Format menu's, which act on the text the caret is in. The editor's own
    keymap answers their keys, so that a chord pressed in another field is not
    taken from it. */
export const formatShortcuts: readonly Shortcut[] = shortcutManifest.filter((entry) => entry.nativeMenu === "Format")

/** The listener accepted metaKey OR ctrlKey everywhere, which claims a chord on
    each platform that belongs to somebody else: on macOS Ctrl+N and Ctrl+O are
    the system's own caret movements inside a text view, and on Windows the Meta
    key is the Windows key. Only the platform's own modifier counts. */
export function commandForKey(
  event: { key: string; code?: string; metaKey: boolean; ctrlKey: boolean; shiftKey: boolean; altKey?: boolean; repeat?: boolean },
  onMac: boolean,
): string | null {
  if (event.repeat) return null
  if (onMac ? !event.metaKey || event.ctrlKey : !event.ctrlKey || event.metaKey) return null
  // Shift turns "]" into "}" on most layouts, so a bracket is read by where it
  // sits on the keyboard rather than by what it types.
  // So is a letter with Option on a Mac, where Option+O types "ø". Not
  // elsewhere: there Ctrl+Alt is how AltGr arrives, typing a letter.
  const key = event.code === "BracketRight" ? "]" : event.code === "BracketLeft" ? "["
    : onMac && event.altKey && event.code === "Backslash" ? "\\"
    : onMac && event.altKey && event.code?.startsWith("Key") ? event.code.slice(3).toLowerCase()
    : arrows[event.key] ?? event.key.toLowerCase()
  // Matching the letter alone made Save answer to Shift+Meta+S as well, and
  // Close tab to Shift+Meta+W. Shift is part of the chord, not a decoration.
  // Zoom in answers "=" however it is reached: Cmd++ is Cmd+Shift+= on a US
  // keyboard, and on a German one "=" is itself Shift+0.
  if ((key === "=" || key === "+") && !event.altKey) return "zoom-in"
  const found = shortcuts.find((entry) => entry.key === key && entry.shift === event.shiftKey
    && Boolean(entry.alt) === Boolean(event.altKey))
  return found ? found.command : null
}

/** The arrow keys, by the name the manifest and the native menu give them. */
const arrows: Record<string, string> = { ArrowLeft: "left", ArrowRight: "right", ArrowUp: "up", ArrowDown: "down" }
const arrowCaps: Record<string, string> = { left: "←", right: "→", up: "↑", down: "↓" }

function capOf(key: string): string {
  return arrowCaps[key] ?? (key === "\\" ? "\\" : key.toUpperCase())
}

/** The chord as separate keys, for drawing one key per cap. Kept beside the
    single string, which is still what a tooltip or a sentence wants. */
export function shortcutKeyParts(shortcut: Shortcut, onMac: boolean): string[] {
  const key = capOf(shortcut.key)
  if (onMac) return [...(shortcut.alt ? ["⌥"] : []), ...(shortcut.shift ? ["⇧"] : []), "⌘", key]
  return [...(shortcut.alt ? ["Alt"] : []), ...(shortcut.shift ? ["Shift"] : []), "Ctrl", key]
}

export function shortcutKeys(shortcut: Shortcut, onMac: boolean): string {
  const key = capOf(shortcut.key)
  if (onMac) return `${shortcut.alt ? "⌥" : ""}${shortcut.shift ? "⇧" : ""}⌘${key}`
  return `${shortcut.alt ? "Alt+" : ""}${shortcut.shift ? "Shift+" : ""}Ctrl+${key}`
}
