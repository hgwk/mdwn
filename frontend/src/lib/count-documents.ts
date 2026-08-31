import type { WorkspaceEntry } from "@/types"

/** How many documents a subtree holds, folders themselves not counted.
 *
 *  Two surfaces state this number to the reader: the sidebar footer, which
 *  counts the workspace, and the trash prompt, which counts the folder it is
 *  about to take - "the least reversible thing MDWN does", by that component's
 *  own comment. They each held their own identical copy of this rule, joined by
 *  nothing, so one could have been changed without the other. Two different
 *  numbers for the same folder is confusing on the footer and worse on the
 *  prompt, where an undercount understates what is about to move.
 */
export function countDocuments(entries: readonly WorkspaceEntry[]): number {
  return entries.reduce(
    (total, entry) => total + (entry.isDir ? countDocuments(entry.children ?? []) : 1),
    0,
  )
}
