import { useEffect, useRef } from "react"

/**
 * Renaming in place replaces the row with a field, so when the field goes the
 * element that had focus no longer exists and the browser drops focus to the
 * body. Measured in the running app: after Enter and after Escape the active
 * element was <body>, so renaming a document by keyboard left the reader nowhere
 * and Tab started again from the top of the window.
 *
 * Cancelling keeps the same row, so that row can put focus back itself. A commit
 * cannot: the row is keyed on its path, so the new name destroys it and builds a
 * different component that never saw the rename. The identity is a device and
 * inode, which a rename does not change, so it is what survives to name the row
 * to return to - handed to the tree, which is still mounted, as a one-shot.
 */
let pendingIdentity: string | null = null

export function returnFocusToRenamedRow(identity: string) {
  if (identity) pendingIdentity = identity
}

/**
 * Opening a document from a row, by keyboard, means wanting to be in it.
 *
 * The pane that arrives takes the focus only when nothing else holds it, because
 * a control that swaps the pane - the view switch, the comparison's Done - must
 * keep its own focus or the next press of the same key types into the document.
 * That rule also stops the editor taking the focus off a row the reader pressed
 * Enter on, which is the one case where they did ask to be moved. Said once here,
 * as a one-shot, the same way a rename hands the focus back.
 */
let openingFromRow = false

export function focusEditorAfterOpeningFromRow() {
  openingFromRow = true
}

/** The same, left for the editor that is still to come. */
export const readerIsAskingToBeInTheDocument = () => openingFromRow

export function readerAskedToBeInTheDocument() {
  const asked = openingFromRow
  openingFromRow = false
  return asked
}

/** Focus goes back only when nothing else has taken it, so a reader who clicked
    elsewhere while the field was open keeps where they went. */
function focusDroppedToBody() {
  return document.activeElement === document.body
}

export function useFocusRowAfterRenaming(renaming: boolean) {
  const container = useRef<HTMLDivElement>(null)
  const was = useRef(false)
  useEffect(() => {
    if (was.current && !renaming && focusDroppedToBody()) {
      container.current?.querySelector<HTMLElement>("[data-tree-row]")?.focus()
    }
    was.current = renaming
  }, [renaming])
  return container
}

/**
 * The arrow keys write tabIndex onto the rows without telling React, so when the
 * row holding the stop goes - trashed, moved, renamed away - React sees nothing
 * to change and Tab skips the whole sidebar. This keeps the invariant: one
 * reachable row, the one React chose unless a survivor already has it.
 */
export function useTreeTabStop(
  tabbablePath: string | undefined,
  /** Where to put the reader when the tree runs out of rows. The tab strip
      answers this the same way - closing the last document focuses the empty
      document panel - and the sidebar has an empty state of its own to stand on.
      Given none, the focus is left where the browser dropped it, because
      standing on an empty tree says nothing about where you are. */
  emptyFocus?: () => HTMLElement | null,
) {
  const tree = useRef<HTMLElement>(null)
  const lastFocused = useRef<{ path: string; index: number } | null>(null)

  // Which row the reader was on, so that if it goes there is somewhere to put
  // them. Read from the tree's own focus rather than from the selection, because
  // the row they are standing on and the document they have open are not the
  // same thing.
  useEffect(() => {
    const container = tree.current
    if (!container) return
    const remember = (event: FocusEvent) => {
      const target = event.target instanceof HTMLElement ? event.target : null
      const row = target?.closest<HTMLElement>("[data-tree-row]")
      if (!row) return
      const rows = allRows(container)
      lastFocused.current = { path: row.dataset.treeRowPath ?? "", index: rows.indexOf(row) }
    }
    container.addEventListener("focusin", remember)
    return () => container.removeEventListener("focusin", remember)
  }, [])

  useEffect(() => {
    const container = tree.current
    if (!container) return
    const renamed = pendingIdentity
    pendingIdentity = null
    if (renamed && focusDroppedToBody()) {
      container.querySelector<HTMLElement>(`[data-tree-row-identity="${renamed}"]`)?.focus()
    }

    // A row the reader was standing on can go without them asking - trashed, or
    // moved out of this tree. Measured in the running app: the active element
    // was <body>, so the tab stop below was repaired and Tab reached the sidebar
    // again, but from the top of the window rather than from where they were.
    // The row that took its place is where they were, so that is where they go.
    const was = lastFocused.current
    if (was && focusDroppedToBody()) {
      const rows = allRows(container)
      if (!rows.some((row) => row.dataset.treeRowPath === was.path)) {
        lastFocused.current = null
        const heir = rows[Math.min(was.index, rows.length - 1)]
        if (heir) {
          rows.forEach((row) => { row.tabIndex = -1 })
          heir.tabIndex = 0
          heir.focus()
          return
        }
        // No heir: the last row has gone. The reader goes to whatever the tree
        // was given as an empty state, and nowhere if it was given none.
        const empty = emptyFocus?.()
        if (empty) {
          empty.focus()
          return
        }
      }
    }

    // One selector that stops at the first hit, so a five thousand row tree is
    // not walked on every render just to learn that nothing is wrong.
    if (container.querySelector('[data-tree-row][tabindex="0"]')) return
    const rows = allRows(container)
    const chosen = rows.find((row) => row.dataset.treeRowPath === tabbablePath) ?? rows[0]
    if (chosen) chosen.tabIndex = 0
  })
  return tree
}

function allRows(container: HTMLElement) {
  return [...container.querySelectorAll<HTMLElement>("[data-tree-row]")]
}
