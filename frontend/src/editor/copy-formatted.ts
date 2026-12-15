import { EditorView } from "@codemirror/view"
import { Marked } from "marked"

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

const escapeHtml = (text: string) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")

const rendering = new Marked({
  gfm: true,
  async: false,
  renderer: {
    // Raw HTML in the document is shown as the text it is: a rendering handed to
    // another program is not the place to run a document's markup.
    html: ({ text }) => /^<\/?sup>$/.test(text) ? text : escapeHtml(text),
    // A picture inside the workspace has no address anywhere else, and its path
    // would say where the reader keeps their files. Its description stays.
    image: ({ href, text }) => /^(?:https?:|data:image\/)/i.test(href)
      ? `<img src="${escapeHtml(href)}" alt="${escapeHtml(text)}">`
      : escapeHtml(text ? `[${text}]` : ""),
  },
})

/** The parts of a document only MDWN draws, put the way any renderer draws. */
function forRendering(markdown: string): string {
  return markdown
    // Front matter is the file's own data, not part of what it says.
    .replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n?/, "")
    // A footnote's note, then the marks citing it.
    .replace(/^\[\^([^\]\s]+)\]:[ \t]?/gm, "<sup>$1</sup> ")
    .replace(/(?<!\\)\[\^([^\]\s]+)\]/g, "<sup>$1</sup>")
    // A callout's type as the bold word it is drawn as.
    .replace(/^(\s*>\s?)\[!([A-Za-z]+)\][+-]?/gm, (_, quote: string, kind: string) =>
      `${quote}**${kind.charAt(0).toUpperCase()}${kind.slice(1).toLowerCase()}**`)
}

export function markdownToHtml(markdown: string): string {
  return `<meta charset="utf-8"><meta name="${copiedHere}">${rendering.parse(forRendering(markdown)) as string}`
}

export const copyFormatted = (view: EditorView): boolean => {
  formattedNext = true
  let copied = false
  try {
    // The copy event is what may write more than one format to the clipboard;
    // this asks the browser for one, from inside the keypress that wanted it.
    copied = document.execCommand("copy") && !formattedNext
  } finally {
    formattedNext = false
  }
  // A web view that will not raise the copy event for a script is asked
  // through the asynchronous clipboard instead, with both formats.
  if (!copied && typeof ClipboardItem !== "undefined" && navigator.clipboard?.write) {
    const markdown = selectedMarkdown(view)
    void navigator.clipboard.write([new ClipboardItem({
      "text/plain": new Blob([markdown], { type: "text/plain" }),
      "text/html": new Blob([markdownToHtml(markdown)], { type: "text/html" }),
    })]).catch(() => undefined)
  }
  return true
}

function selectedMarkdown(view: EditorView): string {
  const { state } = view
  const ranges = state.selection.ranges.filter((range) => !range.empty)
  return ranges.length ? ranges.map((range) => state.sliceDoc(range.from, range.to)).join("\n") : state.doc.toString()
}

export const formattedCopy = EditorView.domEventHandlers({
  // WebKit raises a copy for a script only when there is something selected
  // to copy, or when this says there is: the formatted copy of a whole
  // document starts from a bare caret.
  beforecopy(event) {
    if (formattedNext) event.preventDefault()
    return false
  },
  copy(event, view) {
    if (!formattedNext || !event.clipboardData) return false
    // Marks the copy as done, so the fallback above stays out of it.
    formattedNext = false
    const markdown = selectedMarkdown(view)
    event.clipboardData.setData("text/plain", markdown)
    event.clipboardData.setData("text/html", markdownToHtml(markdown))
    event.preventDefault()
    return true
  },
})
