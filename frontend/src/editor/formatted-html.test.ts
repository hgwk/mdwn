// @vitest-environment jsdom
import { expect, it } from "vitest"

import { markdownToHtml } from "@/editor/formatted-html"

/** What a program that is not a browser makes of the copy: mail, TextEdit,
    Google Docs. Seen by putting it through the system's own reader of HTML. */

it("leaves code as it is, whatever it looks like", () => {
  const html = markdownToHtml("```js\nconst re = /[^abc]/\n> [!NOTE] x ==y== $a_b$\n```\n\nand `[^\"]+` too\n")

  expect(html).toContain("const re = /[^abc]/\n&gt; [!NOTE] x ==y== $a_b$")
  expect(html).toContain("<code>[^&quot;]+</code>")
})

it("says which tasks are done in the text, as a box is dropped", () => {
  const html = markdownToHtml("- [x] done\n- [ ] left\n\n1. [x] **bold** done\n\n2. [ ] left\n\n   more\n").replace(/\s+/g, " ")

  expect(html).toContain("☑ done")
  expect(html).toContain("☐ left")
  expect(html).toContain("<p>☑ <strong>bold</strong> done</p>")
  expect(html).not.toContain("<input")
})

it("keeps mathematics as its TeX, to the letter", () => {
  const tex = "\\int_0^1 x_1 * y_2 * z_3\\,dx \\\\\na_b"
  const html = markdownToHtml(`So $a_1 * b_1 * c\\,d$ and $$x_1 * y * z$$.\n\n$$\n${tex}\n$$\n\nIt is $5 *or* $6.\n`)

  expect(html).toContain("$a_1 * b_1 * c\\,d$ and $$x_1 * y * z$$")
  expect(html).toContain(`<p>$$<br>${tex.replace("\n", "<br>")}<br>$$</p>`)
  expect(html).toContain("$5 <em>or</em> $6")
})

it("gives each footnote its own paragraph, and keeps the rest of a long one with it", () => {
  const html = markdownToHtml("A[^1] and B[^long].\n\n[^1]: First *one*.\n[^long]: Second\n    goes on.\n\n    Its own paragraph.\n\nAfter.\n")

  expect(html).toContain("A<sup>1</sup> and B<sup>long</sup>.")
  expect(html).toContain("<p><sup>1</sup> First <em>one</em>.</p>")
  expect(html).toContain("<p><sup>long</sup> Second\ngoes on.</p>\n<p>Its own paragraph.</p>")
  expect(html).toContain("<p>After.</p>")
  expect(html).not.toContain("<code>")
})

it("does not run a callout's title into what it says", () => {
  expect(markdownToHtml("> [!NOTE] Heads up\n> body\n>\n> more\n\nafter\n"))
    .toContain("<p><strong>Note</strong> Heads up<br>body</p>\n<p>more</p>\n</blockquote>\n<p>after</p>")
  expect(markdownToHtml("- > [!tip]-\n  > body\n")).toContain("<strong>Tip</strong><br>body")
})

it("carries a highlight", () => {
  expect(markdownToHtml("a ==very *big*== thing, x == y\n")).toContain("a <mark>very <em>big</em></mark> thing, x == y")
})

it("describes a picture in words, not in Markdown", () => {
  expect(markdownToHtml("![A *big* \"one\"](a.png) ![B `c`](https://x.dev/b.png)\n"))
    .toContain('[A big &quot;one&quot;] <img src="https://x.dev/b.png" alt="B c">')
})
