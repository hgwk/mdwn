import { formulasIn } from "@/lib/html-math"
import { listsFromWord } from "@/lib/word-lists"

/**
 * What programs put on the clipboard, made into the HTML it stands for. Google
 * Docs writes a nested list as the child of the list instead of the item, Word
 * writes a list as paragraphs, Slack copies the button on a code block. Read
 * as they stand, those lost every nested item or its place.
 */
export function clipboardBody(html: string): HTMLElement {
  const { body } = new DOMParser().parseFromString(html, "text/html")
  // Before the scripts go: MathJax 2 keeps its TeX in one.
  formulasIn(body)
  for (const chrome of body.querySelectorAll("button,script,style,template,[data-stringify-ignore]")) chrome.remove()
  // Safari's word for a space it had to keep, which is not one to keep here.
  for (const space of body.querySelectorAll(".Apple-converted-space")) space.textContent = " "
  listsFromWord(body)
  itemsInLists(body)
  for (const list of body.querySelectorAll<HTMLElement>("ul,ol")) onlyItems(list)
  joinCode(body)
  return body
}

const isList = (node: Node) => node instanceof HTMLElement && /^[UO]L$/.test(node.tagName)
const isItem = (node: Node) => node instanceof HTMLElement && node.tagName === "LI"

/** Items copied without the list they were in, given one. */
function itemsInLists(body: HTMLElement) {
  for (const item of body.querySelectorAll("li")) {
    const parent = item.parentElement!
    if (isList(parent) || parent.closest("li,ul,ol")) continue
    const list = body.ownerDocument.createElement("ul")
    item.before(list)
    for (let next: Node | null = item; next && (isItem(next) || !next.textContent?.trim());) {
      const following: Node | null = next.nextSibling
      list.append(next)
      next = following
    }
  }
}

/** A list left with nothing in it but items: a list inside it goes into the
    item before, and one with no item before is taken apart where it stands. */
function onlyItems(list: HTMLElement) {
  let item: Element | null = null
  for (let node = list.firstChild; node;) {
    const next: ChildNode | null = node.nextSibling
    const holdsItems = isList(node) || (node instanceof HTMLElement && !isItem(node) && node.querySelector("li"))
    if (isItem(node)) {
      item = node as Element
    } else if (holdsItems && !(item && isList(node))) {
      const first: ChildNode | null = node.firstChild
      node.replaceWith(...node.childNodes)
      node = first ?? next
      continue
    } else if (!node.textContent?.trim() && !(node instanceof HTMLElement && node.querySelector("img"))) {
      node.remove()
    } else if (item) {
      item.append(node)
    } else {
      item = list.ownerDocument.createElement("li")
      node.before(item)
      item.append(node)
    }
    node = next
  }
}

/** Code spans that touch are one: side by side, their backticks would run
    together and mean something else. */
function joinCode(body: HTMLElement) {
  for (const code of body.querySelectorAll("code")) {
    const before = code.previousSibling
    if (!(before instanceof HTMLElement) || before.tagName !== "CODE" || code.closest("pre")) continue
    before.append(...code.childNodes)
    code.remove()
  }
}
