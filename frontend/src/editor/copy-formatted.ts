import { EditorView, ViewPlugin } from "@codemirror/view"
import { textStart } from "@/editor/leading-mark"

/**
 * Two ways to copy. Cmd+C copies the Markdown itself, as it always has: the
 * text is the document, and pasting it into another editor or a terminal
 * should give back exactly that. Cmd+Shift+C copies it formatted - headings,
 * emphasis, links, lists, tables - for Google Docs, Mail or Slack, which take
 * the formatted copy and fall back to the Markdown beside it.
 *
 * With nothing selected the formatted copy takes the whole document, which is
 * what is usually being sent somewhere.
 */

let formattedNext = false

/** Says a formatted copy came from MDWN, so pasting it back into MDWN takes
    the Markdown beside it rather than turning the rendering back into some. */
export const copiedHere = "mdwn-formatted-copy"

type Render = typeof import("@/editor/formatted-html").markdownToHtml
let render: Render | null = null

/** What renders the copy, which the first screen does not need. Asked for as an
    editor opens, so it is there by the time anything is copied: the copy event
    takes only what it is given before it returns. */
export async function loadFormattedCopy(): Promise<Render> {
  render ??= (await import("@/editor/formatted-html")).markdownToHtml
  return render
}

export const copyFormatted = (view: EditorView): boolean => {
  let copied = false
  formattedNext = render !== null
  try {
    // The copy event is what may write more than one format to the clipboard;
    // this asks the browser for one, from inside the keypress that wanted it.
    copied = formattedNext && document.execCommand("copy") && !formattedNext
  } finally {
    formattedNext = false
  }
  // A web view that will not raise the copy event for a script is asked
  // through the asynchronous clipboard instead, with both formats - and so is
  // any before the rendering's code has come, which this can wait for.
  if (!copied && typeof ClipboardItem !== "undefined" && navigator.clipboard?.write) {
    const markdown = selectedMarkdown(view)
    void navigator.clipboard.write([new ClipboardItem({
      "text/plain": new Blob([markdown], { type: "text/plain" }),
      "text/html": loadFormattedCopy().then((toHtml) => new Blob([toHtml(markdown)], { type: "text/html" })),
    })]).catch(() => undefined)
  }
  return true
}

function selectedMarkdown(view: EditorView): string {
  const { state } = view
  const ranges = state.selection.ranges.filter((range) => !range.empty)
  return ranges.length ? ranges.map((range) => state.sliceDoc(range.from, range.to)).join("\n") : state.doc.sliceString(textStart(state))
}

export const formattedCopy = [ViewPlugin.define(() => {
  void loadFormattedCopy().catch(() => undefined)
  return {}
}), EditorView.domEventHandlers({
  // WebKit raises a copy for a script only when there is something selected
  // to copy, or when this says there is: the formatted copy of a whole
  // document starts from a bare caret.
  beforecopy(event) {
    if (formattedNext) event.preventDefault()
    return false
  },
  copy(event, view) {
    if (!formattedNext || !render || !event.clipboardData) return false
    // Marks the copy as done, so the fallback above stays out of it.
    formattedNext = false
    const markdown = selectedMarkdown(view)
    event.clipboardData.setData("text/plain", markdown)
    event.clipboardData.setData("text/html", render(markdown))
    event.preventDefault()
    return true
  },
})]
