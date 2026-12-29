import { useSyncExternalStore } from "react"

import type { WorkspaceEntry } from "@/types"

/** Past this many, the tree says how many in one line and marks no row: after a
    `git checkout` a mark on every row tells the reader nothing. */
export const MARKED_ROWS_LIMIT = 50

export interface ChangedDocuments {
  /** Documents another program changed or made, not in front since. */
  documents: ReadonlySet<string>
  /** Those, and the folders that hold them. Empty past the limit. */
  rows: ReadonlySet<string>
}

const none: ChangedDocuments = { documents: new Set(), rows: new Set() }
let current = none
let clear = () => {}
const listeners = new Set<() => void>()

/** Kept in one place rather than handed down: the tabs, every level of the tree
    and the sidebar read it, and one hook writes it. */
export function publishChangedDocuments(next: ChangedDocuments) {
  // The same ones again, which is nearly always: no row is drawn for them.
  if (sameSet(next.documents, current.documents) && sameSet(next.rows, current.rows)) return
  current = next
  listeners.forEach((listener) => listener())
}

export function useChangedDocuments(): ChangedDocuments {
  return useSyncExternalStore(subscribe, () => current)
}

export function onClearChangedDocuments(handler: () => void) {
  clear = handler
  return () => {
    clear = () => {}
    publishChangedDocuments(none)
  }
}

export function clearChangedDocuments() {
  clear()
}

/** One change of one document. By identity, so a document that moves after it
    was looked at does not ask to be looked at again. */
export const changeKey = (entry: WorkspaceEntry) => `${entry.identity || entry.path} ${entry.outside}`

/** The documents changed outside and not looked at, in the order of the tree,
    and the one that comes after `from` in it, round to the first. */
export function findChangedDocuments(tree: WorkspaceEntry[], seen: ReadonlySet<string>, from: string | null) {
  const documents = new Set<string>()
  const folders = new Set<string>()
  let passed = false
  let after: string | undefined
  const visit = (entries: WorkspaceEntry[]): boolean => {
    let holds = false
    for (const entry of entries) {
      if (entry.isDir) {
        if (!visit(entry.children ?? [])) continue
        folders.add(entry.path)
        holds = true
      } else if (entry.path === from) {
        passed = true
      } else if (entry.outside && !seen.has(changeKey(entry))) {
        documents.add(entry.path)
        if (passed) after ??= entry.path
        holds = true
      }
    }
    return holds
  }
  visit(tree)
  const rows = documents.size > MARKED_ROWS_LIMIT ? none.rows : new Set([...documents, ...folders])
  const first: string | undefined = documents.values().next().value
  return { changed: { documents, rows }, next: after ?? first }
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

function sameSet(left: ReadonlySet<string>, right: ReadonlySet<string>) {
  if (left.size !== right.size) return false
  for (const item of left) if (!right.has(item)) return false
  return true
}
