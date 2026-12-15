// @vitest-environment jsdom
import { describe, expect, it } from "vitest"

import { htmlToMarkdown } from "@/lib/html-to-markdown"

describe("formatted text pasted as Markdown", () => {
  it("keeps headings, emphasis, links and code", () => {
    expect(htmlToMarkdown('<h2>Title</h2><p>Some <b>bold</b> and <em>thin </em>text with <a href="https://x.dev/a b">a link</a> and <code>x()</code>.</p>'))
      .toBe("## Title\n\nSome **bold** and *thin* text with [a link](https://x.dev/a%20b) and `x()`.")
  })

  it("keeps lists, nested ones under their item", () => {
    expect(htmlToMarkdown("<ul><li>one<ul><li>inner</li></ul></li><li>two</li></ul><ol start=\"3\"><li>three</li></ol>"))
      .toBe("- one\n  - inner\n- two\n\n3. three")
  })

  it("keeps quotes, code blocks and rules", () => {
    expect(htmlToMarkdown("<blockquote><p>said</p></blockquote><pre><code>let a = 1\n</code></pre><hr>"))
      .toBe("> said\n\n```\nlet a = 1\n```\n\n---")
  })

  it("escapes what would otherwise turn into Markdown", () => {
    expect(htmlToMarkdown("<p><b>a</b> 2*3 [x]</p>")).toBe("**a** 2\\*3 \\[x\\]")
  })

  it("reads Google Docs, which says bold with a style rather than a tag", () => {
    expect(htmlToMarkdown('<b style="font-weight:normal" id="docs-internal-guid-1"><p><span style="font-weight:700">Bold</span> and <span style="font-style:italic">thin</span></p></b>'))
      .toBe("**Bold** and *thin*")
  })

  it("keeps a code block's blank lines, in a list item too", () => {
    expect(htmlToMarkdown("<pre>def a():\n    pass\n\n\ndef b():\n    pass</pre>"))
      .toBe("```\ndef a():\n    pass\n\n\ndef b():\n    pass\n```")
    expect(htmlToMarkdown("<ul><li>step<pre>x\n\ny</pre></li></ul>"))
      .toBe("- step\n  ```\n  x\n\n  y\n  ```")
  })

  it("keeps a table as a table", () => {
    expect(htmlToMarkdown("<table><tr><th>City</th><th>People</th></tr><tr><td>Seoul</td><td>9.7M</td></tr></table>"))
      .toBe("| City | People |\n| --- | --- |\n| Seoul | 9.7M |")
  })

  it("leaves Markdown copied from a code editor alone, bold spans and all", () => {
    expect(htmlToMarkdown('<div><span style="font-weight:bold"># Title</span></div><div><span>- [ ] **b**</span></div>')).toBeNull()
  })

  it("leaves a copy with no structure to the plain paste", () => {
    expect(htmlToMarkdown('<div><span style="color:red">const</span> a = 1</div>')).toBeNull()
  })
})
