/**
 * Word's lists, as lists. On the clipboard each item is a paragraph that names
 * its list and level in its style - "mso-list:l0 level2 lfo1" - with the mark
 * printed as text in a span to be ignored. A further paragraph of an item says
 * only that it is a list paragraph, and its margin says whose.
 */

interface Entry { level: number, list: string, ordered: boolean, start: number, margin: number, content: HTMLElement }
interface Open { level: number, margin: number, list: HTMLElement, item: HTMLElement }

/** An item's list and level, where the style names one. */
const placed = /mso-list:\s*(l\d+)\s+level(\d+)/i
/** A mark that counts: "1.", "a)", "iv.", "가.", "①". The others are glyphs. */
const counting = /[\p{L}\p{N}][.)]$|^\p{No}$/u
const styleOf = (element: Element) => element.getAttribute("style") ?? ""

/** The left margin in points; 36 is the one Word's own list style has. */
function marginOf(element: Element): number {
  const match = /margin-left:\s*(-?[\d.]+)(pt|in|cm|mm)?/i.exec(styleOf(element))
  if (!match) return 36
  const points = { pt: 1, in: 72, cm: 28.35, mm: 2.835 }
  return Number(match[1]) * points[(match[2]?.toLowerCase() ?? "pt") as keyof typeof points]
}

function entry(element: Element, ordered?: boolean): Entry | null {
  const place = placed.exec(styleOf(element))
  if (!place || !(element instanceof HTMLElement)) return null
  const mark = [...element.querySelectorAll("span")].find((span) => /mso-list:\s*ignore/i.test(styleOf(span)))
  const printed = mark?.textContent?.trim() ?? ""
  mark?.remove()
  return {
    level: Number(place[2]), list: place[1], margin: marginOf(element), content: element,
    ordered: ordered ?? counting.test(printed), start: Number(/(\d+)[.)]$/.exec(printed)?.[1] ?? 1),
  }
}

/** The items an element holds: a paragraph is one, and a list Word wrote as a
    list is one for each of its own. Headings keep their number as text. */
function entries(element: Element): Entry[] {
  if (element.tagName === "P" || element.tagName === "DIV") return [entry(element)].filter((made) => made !== null)
  if (!/^[UO]L$/.test(element.tagName)) return []
  const items = [...element.querySelectorAll("li")]
  if (!items.every((item) => placed.test(styleOf(item)) && !item.querySelector("li"))) return []
  return items.map((item) => entry(item, item.parentElement?.tagName === "OL")!)
}

export function listsFromWord(body: HTMLElement) {
  const marked = [...body.querySelectorAll('[style*="mso-list:"]')].filter((element) => placed.test(styleOf(element)))
  for (const parent of new Set(marked.map((element) => (element.closest("ul,ol") ? outermost(element) : element).parentElement!))) gather(parent)
}

function outermost(element: Element): Element {
  let list = element.closest("ul,ol")!
  for (let above = list.parentElement?.closest("ul,ol"); above; above = above.parentElement?.closest("ul,ol")) list = above
  return list
}

function gather(parent: Element) {
  const { ownerDocument } = parent
  let open: Open[] = []
  let current = ""
  for (const element of [...parent.children]) {
    const found = entries(element)
    if (!found.length) {
      const owner = /MsoListParagraph/i.test(element.className) && open.filter((each) => each.margin <= marginOf(element) + 1).at(-1)
      if (owner) {
        owner.item.append(element)
        open = open.slice(0, open.indexOf(owner) + 1)
      } else if (element.textContent?.trim()) open = []
      continue
    }
    for (const { level, list, ordered, start, margin, content } of found) {
      const tag = ordered ? "OL" : "UL"
      if (level === 1 && list !== current) open = []
      current = list
      const item = ownerDocument.createElement("li")
      // The list it goes on with. Word skips levels on the way in, so that is
      // the first one at least as deep, and not only one exactly as deep.
      const at = open.findIndex((each) => each.level >= level)
      const same = at >= 0 && open[at].list.tagName === tag
      if (at >= 0) open = open.slice(0, same ? at + 1 : at)
      const last = open.at(-1)
      if (same && last) {
        last.list.append(item)
        Object.assign(last, { level, item, margin })
      } else {
        const made = ownerDocument.createElement(tag)
        if (ordered && start !== 1) made.setAttribute("start", String(start))
        if (last) last.item.append(made)
        else element.before(made)
        made.append(item)
        open.push({ level, margin, list: made, item })
      }
      item.append(...content.childNodes)
    }
    element.remove()
  }
}
