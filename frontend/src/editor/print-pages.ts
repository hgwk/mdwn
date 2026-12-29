/** What paper asks of a drawn document that a window does not: that it is no
    wider than the page, and that a page does not end in the middle of things. */

/** How far type may shrink before words are broken instead, and after. */
const easy = 0.8
const smallest = 0.65

/** A path is one long word, whose column would take the room of all the rest. */
function breakPaths(table: HTMLElement) {
  for (const code of table.querySelectorAll(".cm-md-code")) {
    const parts = code.textContent!.split(/(?<=\/)(?=[^/])/)
    if (parts.length > 1) code.replaceChildren(...parts.flatMap((part, index) => (index ? [document.createElement("wbr"), part] : [part])))
  }
}

/** A table wider than the paper has its paths broken, and is then set smaller. Past what is easy to read, long
    cells may break within a word, and in the end all of them, rather than the
    last columns be lost. */
export function fitTables(paper: HTMLElement) {
  for (const table of paper.querySelectorAll<HTMLElement>(".cm-md-table")) {
    const width = table.parentElement?.clientWidth ?? 0
    if (table.offsetWidth > width) breakPaths(table)
    const shrink = (least: number) => {
      table.style.fontSize = ""
      // Its borders do not shrink with its type, so once is not always enough.
      for (let size = 1; table.offsetWidth > width; table.style.fontSize = `${size * 0.92}em`) {
        if (size === least) return false
        size = Math.max(least, size * Math.min(0.99, width / table.offsetWidth))
      }
      return true
    }
    if (shrink(easy)) continue
    table.classList.add("mdwn-break-long")
    if (!shrink(smallest)) table.classList.add("mdwn-tight")
  }
}

const isHeading = (line: Element | null) => /cm-md-heading-line-/.test(line?.className ?? "")
const isEmpty = (line: Element) => line.matches(".cm-line") && !line.textContent && !line.querySelector("img, input")

function wrap(first: Element, last: Element) {
  const whole = document.createElement("div")
  whole.className = "mdwn-whole"
  first.before(whole)
  while (whole.lastElementChild !== last) whole.append(whole.nextElementSibling!)
}

/** Drawings, and headings with what follows them, each in a box of its own:
    WebKit keeps a box on one page, but not a line with the next. Only for a
    page nothing edits any more. */
export function keepTogether(page: HTMLElement) {
  for (const last of page.querySelectorAll(":scope > .cm-md-drawing-end")) {
    let first = last
    while (first.previousElementSibling?.matches(".cm-md-drawing:not(.cm-md-drawing-end)")) first = first.previousElementSibling
    wrap(first, last)
  }
  for (let line = page.firstElementChild; line; line = line.nextElementSibling) {
    if (!isHeading(line)) continue
    let last = line
    while (last.nextElementSibling && (isHeading(last) || isEmpty(last))) last = last.nextElementSibling
    wrap(line, last)
    line = last.parentElement!
  }
}
