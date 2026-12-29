// @vitest-environment jsdom
import katex from "katex"
import { describe, expect, it } from "vitest"

import { htmlToMarkdown } from "@/lib/html-to-markdown"

const drawn = (tex: string, displayMode = false) => katex.renderToString(tex, { displayMode })
/** Cut down from what MathJax 3.2 and 4 drew, and from two pages, in December 2026. */
const mathjax4 = (display: string) => `<mjx-container class="MathJax" jax="CHTML" ${display}><mjx-math data-latex="\\frac{a}{b} + x^2" aria-hidden="true"><mjx-mfrac data-latex="\\frac{a}{b}"><mjx-mi data-latex="a"><mjx-c>𝑎</mjx-c></mjx-mi></mjx-mfrac></mjx-math><mjx-assistive-mml><math data-latex="\\frac{a}{b} + x^2"><mi data-latex="a">a</mi></math></mjx-assistive-mml></mjx-container>`
const mathjax3 = '<mjx-container class="MathJax" jax="CHTML"><mjx-math aria-hidden="true"><mjx-mi><mjx-c class="mjx-c1D44E"></mjx-c></mjx-mi></mjx-math><mjx-assistive-mml><math><mi>a</mi><mo>+</mo><mi>b</mi></math></mjx-assistive-mml></mjx-container>'
const wikipedia = (display: string, tex: string) => `<math class="mwe-math-element" ${display} data-mw='{"name":"math","attrs":{},"body":{"extsrc":${JSON.stringify(tex)}}}'><mrow><mi>x</mi></mrow></math>`
const arxiv = '<table class="ltx_equation ltx_eqn_table"><tbody><tr><td class="ltx_eqn_cell ltx_eqn_center_padleft"></td><td class="ltx_eqn_cell"><math class="ltx_Math" alttext="p|q" display="block"><semantics><mi>p</mi><annotation encoding="application/x-tex">p|q</annotation></semantics></math></td><td class="ltx_eqn_cell ltx_eqn_center_padright"></td><td><span class="ltx_tag">(3)</span></td></tr></tbody></table>'

describe("mathematics copied from a page", () => {
  it("is KaTeX's TeX, in a sentence and on its own line", () => {
    expect(htmlToMarkdown(`<p>If ${drawn("a_1 * b_1 < \\frac{1}{2}")}, then</p>`)).toBe("If $a_1 * b_1 < \\frac{1}{2}$, then")
    expect(htmlToMarkdown(`<p>so that ${drawn("x^2", true)} holds</p>`)).toBe("so that\n\n$$x^2$$\n\nholds")
    expect(htmlToMarkdown(`<ul><li>one ${drawn("a\n+ b", true)}</li></ul>`)).toBe("- one\n\n  $$\n  a\n  + b\n  $$")
  })

  it("is not written twice when KaTeX's own wrapper was not copied", () => {
    const inside = new DOMParser().parseFromString(drawn("x^2"), "text/html").querySelector(".katex")!.innerHTML
    expect(htmlToMarkdown(`${inside} here`)).toBe("$x^2$ here")
  })

  it("is MathJax's TeX from version 4 and 2", () => {
    expect(htmlToMarkdown(`<p>If ${mathjax4("")}.</p>`)).toBe("If $\\frac{a}{b} + x^2$.")
    expect(htmlToMarkdown(`<p>If ${mathjax4('display="true"')}</p>`)).toBe("If\n\n$$\\frac{a}{b} + x^2$$")
    expect(htmlToMarkdown('<p>If <span class="MathJax_Preview"></span><span class="MathJax">x2</span><script type="math/tex">x^2</script> is</p>')).toBe("If $x^2$ is")
    expect(htmlToMarkdown('<div class="MathJax_Display">x2</div><script type="math/tex; mode=display">x^2</script>')).toBe("$$x^2$$")
  })

  it("is Wikipedia's and arXiv's TeX", () => {
    expect(htmlToMarkdown(`<p>where ${wikipedia("", "\\pm")} is</p>`)).toBe("where $\\pm$ is")
    expect(htmlToMarkdown(wikipedia('display="block"', "\nx_1 = 1, \\qquad\nx_2 = 2.\n"))).toBe("$$\nx_1 = 1, \\qquad\nx_2 = 2.\n$$")
    expect(htmlToMarkdown(arxiv)).toBe("$$p|q$$\n\n(3)")
  })

  it("keeps its text where the page has no TeX", () => {
    expect(htmlToMarkdown(`<p><b>If</b> ${mathjax3} is</p>`)).toBe("**If** a+b is")
    expect(htmlToMarkdown("<p><b>If</b> <math><mi>x</mi><mo>=</mo><mn>1</mn></math></p>")).toBe("**If** x=1")
  })

  it("is closed by its dollar whatever follows or ends it", () => {
    expect(htmlToMarkdown(`<p>${drawn("n")}2 and ${drawn("a")}${drawn("b")}</p>`)).toBe("$n$ 2 and $a$ $b$")
    expect(htmlToMarkdown(`<p>${drawn("x\\ ")} y</p>`)).toBe("$x$ y")
    expect(htmlToMarkdown(`<p>${drawn("\\$5")} y</p>`)).toBe("`\\$5` y")
  })

  it("stays in its cell of a table and in its heading", () => {
    expect(htmlToMarkdown(`<table><tr><th>a</th><th>b</th></tr><tr><td>${drawn("|x|")}</td><td>${drawn("\\|y\\|")}</td></tr></table>`))
      .toBe("| a | b |\n| --- | --- |\n| $\\vert x\\vert$ | $\\Vert y\\Vert$ |")
    expect(htmlToMarkdown(`<h2>On ${drawn("x^2", true)}</h2>`)).toBe("## On $x^2$")
  })
})
