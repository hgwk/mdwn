import { deleteMarkupBackward, insertNewlineContinueMarkupCommand } from "@codemirror/lang-markdown"
import { Prec } from "@codemirror/state"
import { keymap } from "@codemirror/view"

import { onceRead } from "@/editor/read-through"

/**
 * Enter goes on with a list or a quote, and leaves the list from an empty item.
 *
 * CodeMirror's own binding made an exception of the second item: Enter there
 * put a blank line above it and kept its dash, so a list of one item could not
 * be left by pressing Enter twice as every longer one can. These are its two
 * bindings, at its precedence, without that exception.
 */
export const listContinuation = Prec.high(keymap.of([
  { key: "Enter", run: insertNewlineContinueMarkupCommand({ nonTightLists: false }) },
  { key: "Backspace", run: onceRead(deleteMarkupBackward, () => false) },
]))
