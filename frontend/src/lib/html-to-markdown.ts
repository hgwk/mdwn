/**
 * Formatted text copied from a web page or a word processor, as Markdown: what
 * Obsidian does with the same paste. Only the structure Markdown can say is
 * kept - headings, emphasis, links, lists, quotes, code, pictures, rules -
 * and everything else is reduced to its words.
 */

/** Tags whose presence says the copy carries structure worth keeping. Code
    editors put their text on the clipboard as styled spans and divs - bold
    spans among them, for a Markdown heading - which hold none of these, and
    that paste stays plain: converting it would escape the Markdown it is. */
const meaningful = "h1,h2,h3,h4,h5,h6,strong,b,em,i,a[href],ul,ol,blockquote,pre,img,hr,del,s,table"

/** A line break inside code, kept apart from the ones between blocks so that
    nothing tidying blank lines reaches into the code. Restored at the end. */
const codeBreak = "\uE000"

export function htmlToMarkdown(html: string): string | null {
  const body = new DOMParser().parseFromString(html, "text/html").body
  if (!body.querySelector(meaningful)) return null
  const markdown = blocks(body).replace(/\n{3,}/g, "\n\n").trim().replaceAll(codeBreak, "\n")
  return markdown || null
}

const blockTags = new Set(["P", "DIV", "SECTION", "ARTICLE", "HEADER", "FOOTER", "MAIN", "TABLE", "FIGURE", "H1", "H2", "H3", "H4", "H5", "H6", "UL", "OL", "BLOCKQUOTE", "PRE", "HR"])

/** Block-level content, each block separated by a blank line. */
function blocks(parent: Node): string {
  const out: string[] = []
  let inline = ""
  const flush = () => {
    const text = inline.replace(/[ \t]+/g, " ").replace(/ *\n */g, "\n").trim()
    if (text) out.push(text)
    inline = ""
  }
  for (const node of parent.childNodes) {
    if (node instanceof HTMLElement && (blockTags.has(node.tagName) || node.tagName === "LI")) {
      flush()
      const block = blockOf(node)
      if (block) out.push(block)
    } else {
      inline += inlineOf(node)
    }
  }
  flush()
  return out.join("\n\n")
}

function blockOf(element: HTMLElement): string {
  const tag = element.tagName
  if (/^H[1-6]$/.test(tag)) return `${"#".repeat(Number(tag[1]))} ${squash(inlineChildren(element))}`
  if (tag === "HR") return "---"
  if (tag === "PRE") {
    const code = element.textContent?.replace(/\n$/, "") ?? ""
    const fence = code.includes("```") ? "~~~" : "```"
    return [fence, ...code.split("\n"), fence].join(codeBreak)
  }
  if (tag === "BLOCKQUOTE") return prefixed(blocks(element), "> ", ">")
  if (tag === "UL" || tag === "OL") return list(element, tag === "OL")
  if (tag === "TABLE") return table(element)
  return blocks(element)
}

/** Every line of text prefixed, code lines included, an empty one by `empty`. */
function prefixed(text: string, prefix: string, empty = prefix.trimEnd()): string {
  return text.split(/(\n|\uE000)/).map((part, i) => (i % 2 ? part : part ? prefix + part : empty)).join("")
}

/** A table as a GFM table: the first row is the header, one cell per column. */
function table(element: HTMLElement): string {
  const rows = [...element.querySelectorAll("tr")].map((row) =>
    [...row.querySelectorAll("th,td")].map((cell) => squash(inlineChildren(cell)).replace(/\|/g, "\\|")))
    .filter((cells) => cells.length)
  if (!rows.length) return ""
  const width = Math.max(...rows.map((cells) => cells.length))
  const line = (cells: string[]) => `| ${[...cells, ...Array(width - cells.length).fill("")].join(" | ")} |`
  return [line(rows[0]), line(Array(width).fill("---")), ...rows.slice(1).map(line)].join("\n")
}

function list(element: HTMLElement, ordered: boolean): string {
  const start = Number(element.getAttribute("start") ?? 1) || 1
  const items = [...element.children].filter((child) => child.tagName === "LI")
  return items.map((item, index) => {
    const marker = ordered ? `${start + index}.` : "-"
    const pad = " ".repeat(marker.length + 1)
    const body = blocks(item).replace(/\n\n+/g, "\n")
    return marker + prefixed(body, pad, "").slice(pad.length - 1)
  }).join("\n")
}

function inlineChildren(element: Node): string {
  return [...element.childNodes].map(inlineOf).join("")
}

function inlineOf(node: Node): string {
  if (node.nodeType === Node.TEXT_NODE) return escape(node.textContent ?? "")
  if (!(node instanceof HTMLElement)) return ""
  const inner = () => inlineChildren(node)
  switch (node.tagName) {
    case "BR": return "\n"
    // Google Docs wraps a whole copy in <b style="font-weight:normal"> and says
    // bold and italic with styled spans instead, so the style decides.
    case "STRONG": case "B": return weightOf(node) === "normal" ? inner() : wrap("**", inner())
    case "EM": case "I": return node.style.fontStyle === "normal" ? inner() : wrap("*", inner())
    case "SPAN": {
      let text = inner()
      if (weightOf(node) === "bold") text = wrap("**", text)
      if (node.style.fontStyle === "italic") text = wrap("*", text)
      return text
    }
    case "DEL": case "S": return wrap("~~", inner())
    case "CODE": return code(node.textContent ?? "")
    case "A": {
      const href = node.getAttribute("href") ?? ""
      const text = squash(inner())
      if (!href || href.startsWith("javascript:")) return text
      return `[${text || href}](${href.replace(/ /g, "%20").replace(/\)/g, "%29")})`
    }
    case "IMG": {
      const src = node.getAttribute("src") ?? ""
      return src && !src.startsWith("data:") ? `![${node.getAttribute("alt") ?? ""}](${src.replace(/ /g, "%20")})` : ""
    }
    case "SCRIPT": case "STYLE": case "TEMPLATE": return ""
    case "TD": case "TH": return ` ${inner()} `
    default: return blockTags.has(node.tagName) || node.tagName === "LI" ? `\n${blocks(node)}\n` : inner()
  }
}

function weightOf(element: HTMLElement): "bold" | "normal" | null {
  const weight = element.style.fontWeight
  if (!weight) return null
  if (weight === "bold" || weight === "bolder" || Number(weight) >= 600) return "bold"
  return "normal"
}

/** Emphasis marks go inside the spaces around what they mark, or Markdown does
    not read them as emphasis. */
function wrap(mark: string, text: string): string {
  const match = /^(\s*)([\s\S]*?)(\s*)$/.exec(text)!
  return match[2] ? `${match[1]}${mark}${match[2]}${mark}${match[3]}` : text
}

function code(text: string): string {
  const ticks = text.includes("`") ? "``" : "`"
  return `${ticks}${text}${ticks}`
}

function squash(text: string): string {
  return text.replace(/\s+/g, " ").trim()
}

/** Characters that would otherwise start Markdown of their own. */
function escape(text: string): string {
  return text.replace(/[\\`*_[\]]/g, "\\$&")
}
