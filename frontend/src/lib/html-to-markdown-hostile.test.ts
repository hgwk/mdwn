// @vitest-environment jsdom
import { describe, expect, it } from "vitest"

import { htmlToMarkdown } from "@/lib/html-to-markdown"

/** Any page can be copied from, and a paste is read while the window waits. */
describe("HTML that would hold up the paste, or break what it is pasted into", () => {
  it("gives a merged cell no more columns than the table has", () => {
    // colspan=100 is how pages say "the whole row".
    expect(htmlToMarkdown("<table><tr><td colspan=100>Title</td></tr><tr><td>a</td><td>b</td></tr></table>"))
      .toBe("| Title |  |\n| --- | --- |\n| a | b |")
  })

  it("keeps the columns a merged cell stands over", () => {
    expect(htmlToMarkdown("<table><tr><td rowspan=2 colspan=3>x</td><td>a</td></tr><tr><td>b</td></tr></table>"))
      .toBe("| x | a |\n| --- | --- |\n|  | b |")
  })

  it("does not multiply merged cells that pile up", () => {
    const markdown = htmlToMarkdown(`<table>${"<tr><td colspan=1000 rowspan=65534>word</td></tr>".repeat(300)}</table>`)!
    expect(markdown.match(/word/g)).toHaveLength(300)
    expect(markdown.length).toBeLessThan(1_000_000)
  })

  it.each([
    ["spaces in bold", `<p><b>a${" ".repeat(200_000)}b</b></p>`, "**a b**"],
    ["a folded line of spaces", `<p><b>a</b>${" ".repeat(200_000)}b\nc</p>`, "**a** b c"],
  ])("reads %s in a moment", (_name, html, markdown) => {
    const began = performance.now()
    expect(htmlToMarkdown(html)).toBe(markdown)
    expect(performance.now() - began).toBeLessThan(2000)
  })

  it("joins code spans that touch, in their order", () => {
    expect(htmlToMarkdown("<p><b>x</b> <code>a</code><code>b</code><code>c</code></p>")).toBe("**x** `abc`")
  })

  it("tells each of many lists in a row from the one before", () => {
    const markdown = htmlToMarkdown("<ul><li>a</li></ul>".repeat(4))
    expect(markdown).toBe("- a\n\n* a\n\n- a\n\n* a")
  })

  it.each([
    ["a line break, which browsers leave out", "https://e.org/a\n  b", "[x](https://e.org/a%20%20b)"],
    ["spaces around it", "  https://e.org/a \n", "[x](https://e.org/a)"],
    ["a script in other letters", " JavaScript:alert(1)", "x"],
    ["a script with a break inside", "java\nscript:alert(1)", "x"],
  ])("writes an address with %s", (_name, href, written) => {
    expect(htmlToMarkdown(`<p><b>y</b> <a href="${href}">x</a></p>`)).toBe(`**y** ${written}`)
  })
})
