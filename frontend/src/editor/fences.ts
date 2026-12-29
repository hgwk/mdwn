import type { Transaction } from "@codemirror/state"

/**
 * Fenced code, followed line by line the way CommonMark follows it, for the
 * scanners that read a document's lines rather than its syntax tree (math
 * blocks, diagrams, callouts opening folded): what is inside a fence is code,
 * and nothing in it is drawn as anything else.
 *
 * An opening fence is three or more backticks or tildes, indented at most three
 * spaces, and may carry an info string. The closing fence uses the same
 * character, at least as many of it, and nothing after.
 */

const marker = /^ {0,3}(`{3,}|~{3,})/

export type FenceStep = "open" | "inside" | "close" | null

export class FenceTracker {
  private fence: string | null = null
  private first = true

  /** What this line is: a fence opening or closing, a line inside one, or
      (null) a line of the document outside any. */
  step(text: string): FenceStep {
    // A file can begin with a byte order mark, which is no part of its first line.
    if (this.first) text = text.replace(/^\ufeff/, "")
    this.first = false
    const found = marker.exec(text)?.[1]
    if (!this.fence) {
      if (!found) return null
      // A backtick fence's info string may not hold a backtick.
      if (found[0] === "`" && text.slice(text.indexOf(found) + found.length).includes("`")) return null
      this.fence = found
      return "open"
    }
    if (found && found[0] === this.fence[0] && found.length >= this.fence.length && !text.trim().slice(found.length)) {
      this.fence = null
      return "close"
    }
    return "inside"
  }
}

/** Whether an edit could have changed where fences or the given blocks are:
    a fence character or one of `also` typed or removed, an edit inside a
    block, or an edit on a line that is now a fence line. Typing "```" one key
    at a time never inserts three at once, so a single character counts. */
export function mayMoveBlocks(tr: Transaction, blocks: readonly { from: number, to: number }[], also: RegExp): boolean {
  let may = false
  tr.changes.iterChanges((fromA, toA, fromB, toB, inserted) => {
    if (may) return
    const text = inserted.toString() + tr.startState.sliceDoc(fromA, toA)
    may = /[`~]/.test(text) || also.test(text)
      || blocks.some((block) => fromA <= block.to && toA >= block.from)
      || marker.test(tr.state.doc.lineAt(fromB).text)
      || marker.test(tr.state.doc.lineAt(toB).text)
  })
  return may
}
