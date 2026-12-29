import { syntaxTree } from "@codemirror/language"
import type { ViewUpdate } from "@codemirror/view"

/** Whether what is drawn over the text may have changed: the text did, or the
    part of it on screen, or the parser got further into it. A long document is
    parsed a piece at a time, so the last happens with nothing typed. */
export const textRedraws = (update: ViewUpdate) =>
  update.docChanged || update.viewportChanged || syntaxTree(update.state) !== syntaxTree(update.startState)
