import { focusEditorAfterOpeningFromRow } from "@/components/tree-row-focus"
import { rowForTyping } from "@/components/tree-row-typing"

/** How the file tree's rows answer the keyboard: arrows between and across
    levels, Home and End, typing a name to go to it, F2 to rename and Shift+F10
    for the row's menu. */

/** The rows are in visual order in the DOM, so the row after this one is simply
    the next tree row inside the same tree - including one revealed by an expanded
    folder, which is why this reads the DOM rather than the entry list. */
function moveRowFocus(from: HTMLElement, key: string): boolean {
  const rows = [...(from.closest("nav")?.querySelectorAll<HTMLElement>("[data-tree-row]") ?? [])]
  const index = rows.indexOf(from)
  if (index < 0) return false
  const next = key === "ArrowDown" ? Math.min(index + 1, rows.length - 1)
    : key === "ArrowUp" ? Math.max(index - 1, 0)
    : key === "Home" ? 0
    : key === "End" ? rows.length - 1
    : -1
  if (next < 0) return false
  focusRow(rows, rows[next])
  return true
}

/** The tree is one tab stop, so it goes along with the focus. */
function focusRow(rows: HTMLElement[], target: HTMLElement) {
  rows.forEach((row) => { row.tabIndex = -1 })
  target.tabIndex = 0
  target.focus()
}

export function moveTreeLevel(from: HTMLElement, direction: "child" | "parent"): boolean {
  const rows = [...(from.closest("nav")?.querySelectorAll<HTMLElement>("[data-tree-row]") ?? [])]
  const index = rows.indexOf(from)
  const level = Number(from.getAttribute("aria-level"))
  if (index < 0 || !Number.isFinite(level)) return false
  const target = direction === "child"
    ? rows[index + 1]?.getAttribute("aria-level") === String(level + 1) ? rows[index + 1] : undefined
    : rows.slice(0, index).reverse().find((row) => row.getAttribute("aria-level") === String(level - 1))
  if (!target) return false
  focusRow(rows, target)
  return true
}

/** The row menu holds the only way to favourite, colour, rename, move or trash
    an entry, and it opens on a contextmenu event. Nothing here bound a key for
    it, so it depended on the platform synthesising one: the Menu key does, and
    Apple keyboards have no Menu key, which left those five actions mouse-only on
    macOS. Shift+F10 is the convention, so it opens the same menu at the row. */
function openRowMenu(row: HTMLElement) {
  const target = row.closest("[draggable]") ?? row
  const box = target.getBoundingClientRect()
  target.dispatchEvent(new MouseEvent("contextmenu", {
    bubbles: true,
    cancelable: true,
    clientX: Math.round(box.left + 16),
    clientY: Math.round(box.bottom),
  }))
}

/** Handles a character of a name being typed, and says whether it was one. */
function typeOnRow(event: React.KeyboardEvent<HTMLButtonElement>): boolean {
  const rows = [...(event.currentTarget.closest("nav")?.querySelectorAll<HTMLElement>("[data-tree-row]") ?? [])]
  const found = rowForTyping(rows, event.currentTarget, event.nativeEvent)
  if (found === undefined) return false
  event.preventDefault()
  if (found) focusRow(rows, found)
  return true
}

export function onRowKeyDown(event: React.KeyboardEvent<HTMLButtonElement>, rename: () => void) {
  if (event.key === "F2" && !event.shiftKey && !event.metaKey && !event.ctrlKey && !event.altKey) {
    event.preventDefault()
    rename()
    return
  }
  if (typeOnRow(event)) return
  if ((event.key === "F10" && event.shiftKey) || event.key === "ContextMenu") {
    event.preventDefault()
    openRowMenu(event.currentTarget)
    return
  }
  if (moveRowFocus(event.currentTarget, event.key)) event.preventDefault()
}

export function onFileKeyDown(event: React.KeyboardEvent<HTMLButtonElement>, opens: boolean, rename: () => void) {
  // Before a space is taken as opening the document: it may be in a name.
  if (typeOnRow(event)) return
  // Enter and Space open the document, and a reader who opened it by keyboard
  // wants to be in it - which the arriving editor otherwise refuses, because it
  // will not take the focus off whatever holds it.
  //
  // Not for the row already in front of them: no editor is built, so nothing
  // consumes the word given here and it waits for whichever pane mounts next -
  // a view switch, minutes later - and lets that one take the focus off the
  // control that asked for it. Said only when a document is actually opening.
  if (opens && (event.key === "Enter" || event.key === " ")) focusEditorAfterOpeningFromRow()
  if (event.key === "ArrowLeft" && moveTreeLevel(event.currentTarget, "parent")) {
    event.preventDefault()
    return
  }
  onRowKeyDown(event, rename)
}
