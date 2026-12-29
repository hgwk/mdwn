import { clipboardBody } from "@/lib/clipboard-html"
import { blockTags, codeText, fenceFor, inlineChildren, inlineOfAll, squash } from "@/lib/html-inline"
import { displayFormula, formulaLines, formulaTag } from "@/lib/html-math"
import { onlyCell, tableOf } from "@/lib/html-table"

/**
 * Formatted text copied from a web page or a word processor, as Markdown: what
 * Obsidian does with the same paste. Only the structure Markdown can say is
 * kept - headings, emphasis, links, lists, tables, quotes, code, pictures,
 * rules - and everything else is reduced to its words.
 */

/** Tags whose presence says the copy carries structure worth keeping. Code
    editors put their text on the clipboard as styled spans and divs - bold
    spans among them, for a Markdown heading - which hold none of these, and
    that paste stays plain: converting it would escape the Markdown it is. */
const meaningful = "h1,h2,h3,h4,h5,h6,strong,b,em,i,a[href],ul,ol,blockquote,pre,img,hr,del,s,table,mdwn-tex"

/** A line break inside code, kept apart from the ones between blocks so that
    nothing tidying blank lines reaches into the code. Restored at the end. */
const codeBreak = "\uE000"

export function htmlToMarkdown(html: string): string | null {
  const body = clipboardBody(html)
  if (!body.querySelector(meaningful)) return null
  const markdown = blocks(body).replace(/\n{3,}/g, "\n\n").trim().replaceAll(codeBreak, "\n")
  return markdown || null
}

const blockSelector = [...blockTags, displayFormula].join(",")

interface Block { text: string, tag: string }

/** Block-level content, each block separated by a blank line. */
const blocks = (parent: Node) => blocksIn(parent).map((block) => block.text).join("\n\n")

function blocksIn(parent: Node): Block[] {
  const out: Block[] = []
  let words: Node[] = []
  const flush = () => {
    const text = inlineOfAll(words).replace(/[ \t]+/g, " ").replace(/ *\n */g, "\n").trim()
    if (text) out.push({ text: text.split("\n").map(asWords).join("\n"), tag: "P" })
    words = []
  }
  for (const node of parent.childNodes) {
    if (node instanceof HTMLElement && node.matches(displayFormula)) {
      flush()
      out.push({ text: formulaLines(node).join(codeBreak), tag: formulaTag })
    } else if (node instanceof HTMLElement && blockTags.has(node.tagName)) {
      flush()
      out.push(...blockOf(node))
    } else if (node instanceof HTMLElement && node.tagName !== "A" && node.querySelector(blockSelector)) {
      // An inline element around blocks says nothing about them.
      flush()
      out.push(...blocksIn(node))
    } else {
      words.push(node)
    }
  }
  flush()
  return out
}

/** A line of words that opens as a heading, a list or a rule would, kept as
    the words it was. */
function asWords(line: string): string {
  return line.replace(/^(?:#{1,6}(?=\s|$)|[-+](?=\s|$)|>|~~~|=+$|-{2,}$)/, "\\$&").replace(/^(\d{1,9})([.)])(?=\s|$)/, "$1\\$2")
}

function blockOf(element: HTMLElement): Block[] {
  const tag = element.tagName
  const one = (text: string) => (text ? [{ text, tag }] : [])
  if (/^H[1-6]$/.test(tag)) {
    const text = squash(inlineChildren(element))
    return one(text && `${"#".repeat(Number(tag[1]))} ${text}`)
  }
  if (tag === "HR") return one("---")
  if (tag === "PRE") {
    const code = codeText(element).replace(/\n$/, "")
    const fence = fenceFor(code)
    return one([fence + languageOf(element), ...code.split("\n"), fence].join(codeBreak))
  }
  if (tag === "BLOCKQUOTE") return one(prefixed(blocks(element), "> ", ">"))
  if (tag === "UL" || tag === "OL") return one(list(element, tag === "OL"))
  if (element instanceof HTMLTableElement) {
    // arXiv lays a numbered formula out as a table.
    if (element.matches(".ltx_eqn_table")) return [...element.rows].flatMap((row) => [...row.cells].flatMap(blocksIn))
    const cell = onlyCell(element)
    return cell ? blocksIn(cell) : one(tableOf(element))
  }
  return blocksIn(element)
}

/** The language a page's highlighter names on the code or around it. */
function languageOf(pre: HTMLElement): string {
  for (const element of [pre.querySelector("code"), pre, pre.parentElement]) {
    const named = /(?:^|\s)(?:lang(?:uage)?-|highlight-(?:source|text)-)([a-z\d+#]+)/i.exec(element?.className ?? "")
    if (named) return named[1]
  }
  return ""
}

/** Every line of text prefixed, code lines included, an empty one by `empty`. */
function prefixed(text: string, prefix: string, empty = prefix.trimEnd()): string {
  return text.split(/(\n|\uE000)/).map((part, i) => (i % 2 ? part : part ? prefix + part : empty)).join("")
}

/** Whether the list follows another of its kind, which would take it in as its
    own: a different mark is what says that a new list begins. */
const following = new WeakMap<Element, boolean>()
function follows(list: HTMLElement): boolean {
  const known = following.get(list)
  if (known !== undefined) return known
  let before = list.previousSibling
  while (before && !before.textContent?.trim() && !(before instanceof HTMLElement && before.matches("hr,img,:has(hr,img)"))) before = before.previousSibling
  const answer = before instanceof HTMLElement && before.tagName === list.tagName && !follows(before)
  following.set(list, answer)
  return answer
}

function list(element: HTMLElement, ordered: boolean): string {
  const start = Number(element.getAttribute("start") ?? 1)
  const other = follows(element)
  return [...element.children].map((item, index) => {
    const marker = ordered ? `${start + index}${other ? ")" : "."}` : other ? "*" : "-"
    const pad = " ".repeat(marker.length + 1)
    const box = boxOf(item)
    const body = blocksIn(item).map(({ text, tag }, i) =>
      // A list or a fence may follow the item's text at once; words need a line.
      (i ? (/^(?:UL|OL|PRE)$/.test(tag) ? "\n" : "\n\n") : "") + text).join("")
    return marker + prefixed(box + body, pad, "").slice(pad.length - 1)
  }).join("\n")
}

/** A task's box: GitHub's is a field in the item, Google Docs' is the item. */
function boxOf(item: Element): string {
  const field = item.querySelector("input[type=checkbox]")
  const checked = field?.closest("li") === item ? field.hasAttribute("checked")
    : item.hasAttribute("aria-checked") ? item.getAttribute("aria-checked") === "true" : null
  return checked === null ? "" : checked ? "[x] " : "[ ] "
}
