// @vitest-environment jsdom
import { describe, expect, it } from "vitest"

import * as sample from "@/lib/clipboard-samples.test-support"
import { htmlToMarkdown } from "@/lib/html-to-markdown"

describe("what other programs put on the clipboard", () => {
  it("nests Google Docs' lists, whose sub-lists stand beside their item", () => {
    expect(htmlToMarkdown(sample.docsNested)).toBe("1. one\n   - A\n     1. deep\n2. two\n\nafter")
  })

  it("keeps every item of a Google Docs list copied from its middle, in order", () => {
    expect(htmlToMarkdown(sample.docsPartial)).toBe("1. F\n2. G\n3. K\n   1. L\n   2. M")
  })

  it("keeps the boxes of a Google Docs checklist", () => {
    expect(htmlToMarkdown(sample.docsChecklist)).toBe("- [x] done\n- [ ] open")
  })

  it("reads Word's lists, which are paragraphs with a level and a printed mark", () => {
    expect(htmlToMarkdown(sample.wordNested)).toBe("1. A\n2. B\n   1. C\n      1. D\n   2. E\n3. G")
    expect(htmlToMarkdown(sample.wordSkipped)).toBe("1. A\n   1. B\n   2. C\n2. D")
    expect(htmlToMarkdown(sample.wordBullets)).toBe("- top\n  - round\n    - square\n\nafter the list")
  })

  it("keeps a Word item's further paragraphs in the item they belong to", () => {
    expect(htmlToMarkdown(sample.wordContinued)).toBe("1. A\n\n   more of A\n2. B\n   1. C\n\n      more of C\n\n   more of B\n\noutside")
  })

  it("reads a Word list written partly as paragraphs and partly as lists", () => {
    expect(htmlToMarkdown(sample.wordMixed)).toBe("- one\n  - under one\n- two")
  })

  it("keeps the columns of merged Google Sheets cells", () => {
    expect(htmlToMarkdown(sample.sheets)).toBe("| Region | Sales |  |\n| --- | --- | --- |\n|  | 2024 | 2025 |\n| Seoul | 1\\|2 | 3 4 |")
  })

  it("reads an Excel range without the hidden row it ends with", () => {
    expect(htmlToMarkdown(sample.excel)).toBe("| Very long text |  |\n| --- | --- |\n| a | 1 |")
  })

  it("reads a Slack message without the button on its code", () => {
    expect(htmlToMarkdown(sample.slack)).toBe("Said **bold**\n\n- one\n  - two\n    - three\n\n`ab` end\n\n```\nline 1\nline 2\n```")
  })

  it("keeps GitHub's task boxes, a code block's language and a table's alignment", () => {
    expect(htmlToMarkdown(sample.github)).toBe("- [x] done\n- [ ] open\n  - [ ] inner\n\n```js\nconst a = 1\n\na()\n```\n\n| L | R |\n| :--- | ---: |\n| x | 1 |")
  })
})

describe("text that must not go missing or change its meaning", () => {
  it("keeps what stands in a list outside any item", () => {
    expect(htmlToMarkdown("<ul><p>loose</p><li>one</li><div>more</div><div><li>two</li></div></ul>")).toBe("- loose\n- one\n\n  more\n- two")
  })

  it("gives an item copied without its list one", () => {
    expect(htmlToMarkdown('<li><input type="checkbox"> a</li>\n<li>b</li><p>c</p>')).toBe("- [ ] a\n- b\n\nc")
  })

  it("keeps an item's paragraphs apart", () => {
    expect(htmlToMarkdown("<ul><li><p>one</p><p>two</p></li><li>three</li></ul>")).toBe("- one\n\n  two\n- three")
  })

  it("keeps two lists in a row two lists, each with its numbers", () => {
    expect(htmlToMarkdown("<ol><li>a</li></ol><ol><li>b</li></ol>")).toBe("1. a\n\n1) b")
    expect(htmlToMarkdown("<ul><li>a</li></ul>\n<p>&nbsp;</p><ul><li>b</li></ul>")).toBe("- a\n\n* b")
    expect(htmlToMarkdown("<ul><li>a</li></ul><hr><ul><li>b</li></ul>")).toBe("- a\n\n---\n\n- b")
  })

  it("reads the line breaks of the HTML source as spaces, and those of the text as breaks", () => {
    expect(htmlToMarkdown("<p><b>one</b>\ntwo<br>three</p>")).toBe("**one** two\nthree")
  })

  it("joins runs with the same emphasis, which would otherwise print their marks", () => {
    expect(htmlToMarkdown('<p><b>a</b><b>b</b> <span style="font-weight:700">c</span><span style="font-weight:700;font-style:italic">d</span><s>e</s></p>'))
      .toBe("**ab** **c*d***~~e~~")
    expect(htmlToMarkdown("<p><b>a <span><strong>b</strong></span></b></p>")).toBe("**a b**")
  })

  it("keeps a table's caption, and only the words of a table inside a cell", () => {
    expect(htmlToMarkdown("<table><caption>Cap</caption><tr><td>a<table><tr><td>x</td><td>y</td></tr></table></td><td>b<pre>c\nd</pre></td></tr></table>"))
      .toBe("Cap\n\n| a x y | b `c d` |\n| --- | --- |")
  })

  it("reads a table that only lays out a page as what it holds", () => {
    expect(htmlToMarkdown("<table><tr><td><h2>T</h2><p>one</p><table><tr><td>a</td><td>b</td></tr></table></td></tr></table>"))
      .toBe("## T\n\none\n\n| a | b |\n| --- | --- |")
    expect(htmlToMarkdown("<table><tr><td>one cell</td></tr></table>")).toBe("one cell")
  })

  it("keeps the lines of a code block however they are broken", () => {
    expect(htmlToMarkdown('<pre><code class="language-ts">a<br>b</code></pre>')).toBe("```ts\na\nb\n```")
    expect(htmlToMarkdown("<pre><div>a</div><div>b</div></pre>")).toBe("```\na\nb\n```")
    expect(htmlToMarkdown("<pre>```\n~~~\nx</pre>")).toBe("````\n```\n~~~\nx\n````")
  })

  it("holds code that has backticks of its own", () => {
    expect(htmlToMarkdown("<p><b>x</b> <code>`a``b`</code></p>")).toBe("**x** ``` `a``b` ```")
  })

  it("shows tags and line openings that were text as text", () => {
    expect(htmlToMarkdown("<p><b>x</b> &lt;div&gt; a &lt; b &amp;copy;</p><p># no</p><p>1. no<br>- no</p>"))
      .toBe("**x** \\<div> a < b \\&copy;\n\n\\# no\n\n1\\. no\n\\- no")
  })

  it("leaves an address as it is", () => {
    expect(htmlToMarkdown("<p><b>x</b> https://x.dev/a_b_c a_b</p>")).toBe("**x** https://x.dev/a_b_c a\\_b")
  })

  it("keeps blocks inside an inline wrapper apart, their nesting with them", () => {
    expect(htmlToMarkdown("<span><h2>T</h2><ul><li>a<ul><li>b</li></ul></li></ul></span>")).toBe("## T\n\n- a\n  - b")
    expect(htmlToMarkdown('<a href="/x"><h3>Card</h3><p>words</p></a>')).toBe("[Card words](/x)")
  })
})
