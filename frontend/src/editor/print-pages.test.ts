// @vitest-environment jsdom
import { expect, it } from "vitest"

import { fitTables, keepTogether } from "@/editor/print-pages"

const line = (text: string, name = "") => `<div class="cm-line ${name}">${text}</div>`
const heading = (text: string) => line(text, "cm-md-heading-line-2")
const drawn = (text: string) => line(text, "cm-md-codeblock cm-md-drawing")
const drawnEnd = (text: string) => line(text, "cm-md-codeblock cm-md-drawing cm-md-drawing-end")

function wholes(html: string) {
  const page = document.createElement("div")
  page.innerHTML = html
  const text = page.textContent
  keepTogether(page)
  expect(page.textContent).toBe(text)
  return [...page.querySelectorAll(".mdwn-whole")].map((whole) => whole.textContent)
}

it("keeps a drawing whole, and apart from the one after it", () => {
  expect(wholes(line("a") + drawn("1") + drawn("2") + drawnEnd("3") + drawn("4") + drawnEnd("5") + line("b"))).toEqual(["123", "45"])
})

it("keeps a heading with what it is about, over empty lines and smaller headings", () => {
  expect(wholes(line("a") + heading("H") + line("") + heading("I") + line("") + line("text") + line("b"))).toEqual(["HItext"])
  expect(wholes(heading("H") + line("") + drawn("1") + drawnEnd("2"))).toEqual(["H12", "12"])
})

it("has nothing to keep with a heading that ends the document", () => {
  expect(wholes(line("a") + heading("H"))).toEqual(["H"])
})

/** jsdom lays nothing out: a table is as wide as its type is large, and
    narrower where its words may break. */
function fitted(natural: number, brokenLong: number, borders = 0) {
  const paper = document.createElement("div")
  paper.innerHTML = '<div><table class="cm-md-table"></table></div>'
  const table = paper.querySelector("table")!
  Object.defineProperty(paper.firstChild, "clientWidth", { value: 600 })
  Object.defineProperty(table, "offsetWidth", { get: () => {
    const wide = table.classList.contains("mdwn-tight") ? 100 : table.classList.contains("mdwn-break-long") ? brokenLong : natural
    return Math.max(600, borders + wide * (parseFloat(table.style.fontSize || "0.92") / 0.92))
  } })
  fitTables(paper)
  return [table.style.fontSize, table.className.replace("cm-md-table", "").trim()]
}

it("goes on shrinking a table that is a pixel over", () => {
  expect(fitted(700, 500, 3)[1]).toBe("")
})

it("sets a wide table smaller before it breaks the words in it", () => {
  expect(fitted(600, 500)).toEqual(["", ""])
  expect(fitted(700, 500)[1]).toBe("")
  expect(fitted(1000, 700)[1]).toBe("mdwn-break-long")
  expect(fitted(3000, 2000)[1]).toBe("mdwn-break-long mdwn-tight")
})

it("lets a path in a table too wide go on after its slashes", () => {
  const paper = document.createElement("div")
  paper.innerHTML = '<div><table class="cm-md-table"><td><span class="cm-md-code">src/lib/a.ts</span> and/or</td></table></div>'
  const table = paper.querySelector("table")!
  Object.defineProperty(paper.firstChild, "clientWidth", { value: 600 })
  Object.defineProperty(table, "offsetWidth", { get: () => (table.querySelector("wbr") ? 600 : 900) })
  fitTables(paper)

  expect(table.querySelector("td")!.innerHTML).toBe('<span class="cm-md-code">src/<wbr>lib/<wbr>a.ts</span> and/or')
  expect(table.style.fontSize).toBe("")
})
