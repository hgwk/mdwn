import { formulaTag, inlineFormula } from "@/lib/html-math"

/** The words of an element as Markdown: emphasis, links, code, pictures, formulas. */

export const blockTags = new Set(["P", "DIV", "SECTION", "ARTICLE", "ASIDE", "NAV", "HEADER", "FOOTER", "MAIN", "ADDRESS", "FORM", "FIELDSET", "DETAILS", "SUMMARY", "DL", "DT", "DD", "TABLE", "FIGURE", "FIGCAPTION", "H1", "H2", "H3", "H4", "H5", "H6", "UL", "OL", "LI", "BLOCKQUOTE", "PRE", "HR"])

/** What an element's text is marked with, outermost first. Google Docs wraps a
    whole copy in <b style="font-weight:normal"> and says bold, italic and struck
    with styled spans instead, so the style decides. */
function marksOf(node: Node): string[] {
  if (!(node instanceof HTMLElement)) return []
  const { tagName, style } = node
  if (tagName === "DEL" || tagName === "S" || tagName === "STRIKE") return ["~~"]
  if (!/^(?:STRONG|B|EM|I|SPAN)$/.test(tagName)) return []
  const weight = style.fontWeight
  const bold = weight ? /^bold/.test(weight) || Number(weight) >= 600 : tagName === "STRONG" || tagName === "B"
  const italic = style.fontStyle ? style.fontStyle === "italic" : tagName === "EM" || tagName === "I"
  const struck = /line-through/.test(node.getAttribute("style") ?? "")
  return [bold && "**", italic && "*", struck && "~~"].filter((mark) => mark !== false)
}

/** Neighbours marked alike are marked once, and so is what is marked already
    around them: "**a****b**" prints its marks. */
export function inlineOfAll(nodes: Iterable<Node>, inside: string[] = []): string {
  return marked([...nodes].map((node) => ({ node, marks: marksOf(node).filter((mark) => !inside.includes(mark)) })), inside)
}

export const inlineChildren = (element: Node, inside?: string[]) => inlineOfAll(element.childNodes, inside)

function marked(runs: { node: Node, marks: string[] }[], inside: string[]): string {
  let out = ""
  for (let i = 0; i < runs.length;) {
    const [mark] = runs[i].marks
    if (!mark) {
      out += inlineOf(runs[i].node, inside)
      i += 1
      continue
    }
    let end = i
    while (runs[end]?.marks[0] === mark) end += 1
    out += wrap(mark, marked(runs.slice(i, end).map(({ node, marks }) => ({ node, marks: marks.slice(1) })), [...inside, mark]))
    i = end
  }
  return out
}

/** An element inside a heading, a cell or a link, where a block is only words. */
function inlineOf(node: Node, inside: string[]): string {
  if (node.nodeType === Node.TEXT_NODE) return escape(spaced(node))
  if (!(node instanceof HTMLElement)) return ""
  switch (node.tagName) {
    case "BR": return "\n"
    case "CODE": return code(codeText(node).trim())
    case "PRE": return ` ${code(codeText(node).trim())} `
    case "A": {
      const href = addressIn(node, "href")
      const text = squash(inlineChildren(node, inside))
      if (!href || /^javascript:/i.test(href)) return text
      return `[${text || href}](${address(href)})`
    }
    case "IMG": {
      const src = addressIn(node, "src")
      return src && !/^data:/i.test(src) ? `![${escape(squash(node.getAttribute("alt") ?? ""))}](${address(src)})` : ""
    }
    case formulaTag: {
      const formula = inlineFormula(node)
      return "tex" in formula ? formula.tex : code(formula.code)
    }
    case "LI": return ` - ${inlineChildren(node, inside)} `
    default: return blockTags.has(node.tagName) || /^T[DH]$/.test(node.tagName) ? ` ${inlineChildren(node, inside)} ` : inlineChildren(node, inside)
  }
}

/** An address as a browser reads it: without the breaks it was folded at. */
const addressIn = (node: HTMLElement, name: string) => (node.getAttribute(name) ?? "").replace(/[\t\n\r]/g, "").trim()

const address = (url: string) => url.replace(/ /g, "%20").replace(/\(/g, "%28").replace(/\)/g, "%29")

/** A text's own line breaks are where its HTML was folded, and read as spaces,
    unless its style says they are kept. */
function spaced(node: Node): string {
  const text = node.textContent ?? ""
  if (!text.includes("\n") || node.parentElement?.closest('[style*="white-space: pre"],[style*="white-space:pre"]')) return text
  return text.replace(/\s+/g, (space) => (space.includes("\n") ? " " : space))
}

/** Emphasis marks go inside the spaces around what they mark, or Markdown does
    not read them as emphasis. */
function wrap(mark: string, text: string): string {
  const words = text.trim()
  if (!words) return text
  const from = text.indexOf(words)
  return `${text.slice(0, from)}${mark}${words}${mark}${text.slice(from + words.length)}`
}

const longestRun = (text: string) => Math.max(0, ...(text.match(/`+/g) ?? []).map((run) => run.length))

function code(text: string): string {
  if (!text) return ""
  const ticks = "`".repeat(longestRun(text) + 1)
  const pad = /^`|`$/.test(text) ? " " : ""
  return ticks + pad + text.replace(/\n/g, " ") + pad + ticks
}

/** A fence no line of the code can close. */
export const fenceFor = (text: string) => "`".repeat(Math.max(3, longestRun(text) + 1))

/** Code as it was drawn, whether its lines are text, breaks or blocks. */
export function codeText(element: Node): string {
  let out = ""
  for (const node of element.childNodes) {
    if (!(node instanceof HTMLElement)) out += node.nodeType === Node.TEXT_NODE ? node.textContent : ""
    else if (node.tagName === "BR") out += "\n"
    else if (!blockTags.has(node.tagName)) out += codeText(node)
    else out += `${out && !out.endsWith("\n") ? "\n" : ""}${codeText(node).replace(/\n$/, "")}\n`
  }
  return out
}

export function squash(text: string): string {
  return text.replace(/\s+/g, " ").trim()
}

/** Characters that would otherwise start Markdown or HTML of their own, except
    in an address, which a backslash would break. */
function escape(text: string): string {
  return text.split(/(https?:\/\/[^\s<>]+)/).map((part, i) =>
    (i % 2 ? part : part.replace(/[\\`*_[\]]|<(?=[a-z/!?])|&(?=#?\w+;)/gi, "\\$&"))).join("")
}
