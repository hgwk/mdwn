import { Marked, Renderer } from "marked"

import { copiedHere } from "@/editor/copy-formatted"
import { escapeHtml, formattedSyntax } from "@/editor/formatted-syntax"
import { isDrawable } from "@/editor/html-blocks"
import { attributesOf } from "@/editor/html-tags"
import { character } from "@/editor/plain-text"

/** Markdown as the HTML a formatted copy carries. Loaded as an editor opens;
    see copy-formatted. */

/** A picture's description comes ready for HTML, and is made ready again below. */
const asWritten = (html: string) => html.replace(/&(?:amp|lt|gt|quot|#39);/g, character)

// A picture inside the workspace has no address anywhere else, and its path
// would say where the reader keeps their files. Its description stays.
const picture = (href: string, text: string) => /^(?:https?:|data:image\/)/i.test(href)
  ? `<img src="${escapeHtml(href)}" alt="${escapeHtml(text)}">`
  : escapeHtml(text ? `[${text}]` : "")

/** The HTML MDWN draws, by the same list of tags, written again with nothing of
    theirs but where a link points and how a block is aligned. The rest is shown
    as the text it is: a rendering handed to another program is not the place to
    run a document's markup. A disclosure goes open: mail and word processors do
    not know one, and would lose what it holds. */
function carried(html: string): string {
  const said = html.replace(/<!--[\s\S]*?-->/g, "")
  if (!isDrawable(said)) return escapeHtml(said)
  return said.replace(/<(\/?)([a-z][\w:-]*)((?:"[^"]*"|'[^']*'|[^"'<>])*)>|[<>]/gi, (tag, slash: string, written?: string) => {
    if (!written) return escapeHtml(tag)
    const name = written.toLowerCase()
    const { href = "", align = "", src = "", alt = "" } = slash ? {} : attributesOf(tag)
    if (name === "details" || name === "picture" || name === "source") return ""
    if (name === "summary") return slash ? "</strong></p>" : "<p><strong>"
    if (name === "img") return picture(src, alt)
    if (name === "a" && /^(?:https?:|mailto:)/i.test(href)) return `<a href="${escapeHtml(href)}">`
    return `<${slash}${name}${/^(?:left|center|right)$/i.test(align) ? ` align="${align}"` : ""}>`
  })
}

const rendering = new Marked({ gfm: true, async: false, ...formattedSyntax }, {
  renderer: {
    html: ({ text }) => carried(text),
    image({ href, text, tokens }) {
      return picture(href, tokens ? asWritten(this.parser.parseInline(tokens, this.parser.textRenderer)) : text)
    },
    // A box is dropped by whatever is not a browser, and with it whether the
    // task is done.
    checkbox: ({ checked }) => (checked ? "☑" : "☐"),
    // Without it TextEdit, among others, draws a table with no lines at all.
    table(token) {
      return Renderer.prototype.table.call(this, token).replace("<table>", '<table border="1" cellspacing="0">')
    },
  },
})

export function markdownToHtml(markdown: string): string {
  // Front matter is the file's own data, not part of what it says.
  const said = markdown.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n?/, "")
  return `<meta charset="utf-8"><meta name="${copiedHere}">${rendering.parse(said) as string}`
}
