/**
 * Mathematics copied from a web page, as the TeX it was written in. KaTeX,
 * MathJax 4, arXiv and Wikipedia each leave the TeX in the page beside what
 * they draw; MathJax 3 and plain MathML do not, and what they draw is kept as
 * its text. Each formula becomes one element of a made-up name holding its TeX,
 * which html-inline.ts and html-to-markdown.ts write between dollars.
 */

export const formulaTag = "MDWN-TEX"
export const displayFormula = "mdwn-tex[display]"

const annotation = 'annotation[encoding="application/x-tex"]'

export function formulasIn(body: HTMLElement) {
  for (const source of body.querySelectorAll(annotation)) {
    const math = source.closest("math")
    const root = source.closest(".katex-display") ?? source.closest(".katex") ?? source.closest(".katex-mathml") ?? math
    // Copied without the element around both, KaTeX's drawing stands beside.
    if (root?.matches(".katex-mathml") && root.nextElementSibling?.matches(".katex-html")) root.nextElementSibling.remove()
    if (root) put(root, source.textContent ?? "", root.matches(".katex-display") || math?.getAttribute("display") === "block")
  }
  // MathJax 4 marks every part with its TeX; the first is the whole of it.
  for (const drawn of body.querySelectorAll("mjx-container")) {
    const tex = drawn.querySelector("[data-latex]")?.getAttribute("data-latex")
    if (tex) put(drawn, tex, drawn.getAttribute("display") === "true")
  }
  for (const script of body.querySelectorAll<HTMLScriptElement>('script[type^="math/tex"]')) {
    // MathJax 2 draws ahead of the script it read.
    while (script.previousElementSibling?.matches('[class^="MathJax"]')) script.previousElementSibling.remove()
    put(script, script.textContent ?? "", script.type.includes("mode=display"))
  }
  for (const math of body.querySelectorAll("math")) {
    const tex = wikipediaSource(math)
    if (tex) put(math, tex, math.getAttribute("display") === "block")
    else math.replaceWith(textOf(math))
  }
}

function wikipediaSource(math: Element): string | null {
  try {
    const source: unknown = JSON.parse(math.getAttribute("data-mw") ?? "null")?.body?.extsrc
    return typeof source === "string" ? source : null
  } catch { return null }
}

function textOf(math: Element): string {
  for (const note of math.querySelectorAll("annotation,annotation-xml")) note.remove()
  return (math.textContent ?? "").replace(/\s+/g, " ").trim()
}

function put(root: Element, source: string, display: boolean) {
  if (!source.trim()) return
  // A bar would end a table's cell, and escaped it would be another symbol.
  const tex = root.closest("td,th") && !root.closest(".ltx_eqn_table")
    ? source.replace(/\\\|/g, "\\Vert ").replace(/\|/g, "\\vert ") : source
  const formula = root.ownerDocument.createElement(formulaTag)
  formula.textContent = tex
  if (display) formula.setAttribute("display", "")
  root.replaceWith(formula)
  // A dollar with a digit or another dollar after it closes nothing.
  if (/^\d/.test(formula.nextSibling?.textContent ?? "")) formula.after(" ")
  if (formula.previousSibling?.nodeName === formulaTag) formula.before(" ")
}

/** In a sentence, on one line. TeX with a dollar of its own cannot be written
    between dollars, and is kept as code. */
export function inlineFormula(formula: Node): { tex: string } | { code: string } {
  const tex = (formula.textContent ?? "").replace(/(?<!\\)%.*$/gm, "").replace(/\s+/g, " ").trim()
  if (tex.includes("$")) return { code: tex }
  // A space or a break asked for at the end would escape the closing dollar.
  return { tex: `$${tex.replace(/\s*\\+$/, "")}$` }
}

/** On lines of its own, a blank one left out: it would end a paragraph in TeX. */
export function formulaLines(formula: Node): string[] {
  const lines = (formula.textContent ?? "").split("\n").map((line) => line.trimEnd()).filter(Boolean)
  return lines.length === 1 && !lines[0].includes("$") ? [`$$${lines[0].trim()}$$`] : ["$$", ...lines, "$$"]
}
