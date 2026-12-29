/**
 * What other programs put on the clipboard as HTML, cut down to the elements
 * and attributes that carry the structure. Each keeps the shape of a published
 * capture; the words are ours. Nothing here was read from a clipboard.
 *
 * - Google Docs and Word: ckeditor5, packages/ckeditor5-paste-from-office/tests/_data
 *   (paste-from-google-docs/lists/*, list/nested, list/multi-block, list/mixed-elements)
 * - Google Sheets: facebook/lexical, TablesHTMLCopyAndPaste.test.ts
 * - Excel: handsontable, src/utils/__tests__/parseTable.unit.ts
 * - Slack: horyu/md2slack, dev-tools/clipboard-debug.html
 * - GitHub: the page markup of a rendered README and of a task list
 */

const docsItem = (text: string, attributes = "") =>
  `<li dir="ltr" ${attributes}style="font-weight:400;white-space:pre;"><p dir="ltr" role="presentation"><span style="font-weight:400;white-space:pre-wrap;">${text}</span></p></li>`
const docs = (body: string) => `<meta charset='utf-8'><b style="font-weight:normal;" id="docs-internal-guid-6aba46e4">${body}</b>`

/** A nested list is the child of the list, not of the item above it. */
export const docsNested = docs(`<ol>${docsItem("one")}<ul>${docsItem("A")}<ol>${docsItem("deep")}</ol></ul>${docsItem("two")}</ol><p><span>after</span></p>`)

/** Copied from the middle: the first items are deeper than anything above. */
export const docsPartial = docs(`<ol><ol><ol>${docsItem("F")}</ol>${docsItem("G")}</ol>${docsItem("K")}<ol><ol>${docsItem("L")}</ol>${docsItem("M")}</ol></ol>`)

export const docsChecklist = docs(`<ul>${docsItem("done", 'role="checkbox" aria-checked="true" ')}${docsItem("open", 'role="checkbox" aria-checked="false" ')}</ul>`)

const wordMark = (mark: string) =>
  `<![if !supportLists]><span style='mso-fareast-font-family:Calibri'><span style='mso-list:Ignore'>${mark}<span style='font:7.0pt "Times New Roman"'>&nbsp;&nbsp;&nbsp; </span></span></span><![endif]>`
const wordItem = (level: number, mark: string, text: string, list = "l0", margin = level > 1 ? `margin-left:${level * 36}.0pt;` : "") =>
  `<p class=MsoListParagraphCxSpMiddle style='${margin}text-indent:-18.0pt;mso-list:${list} level${level} lfo1'>${wordMark(mark)}<span lang=EN-US>${text}<o:p></o:p></span></p>\n\n`
const word = (body: string) => `<html xmlns:o="urn:schemas-microsoft-com:office:office"><head><style>p.MsoNormal {margin:0cm;}</style></head><body lang=EN-US><!--StartFragment-->${body}<!--EndFragment--></body></html>`

/** Lists are paragraphs that carry a level and a printed mark. */
export const wordNested = word(wordItem(1, "1.", "A") + wordItem(1, "2.", "B") + wordItem(2, "a.", "C") + wordItem(4, "1.", "D") + wordItem(2, "b.", "E") + wordItem(1, "3.", "G"))
export const wordSkipped = word(wordItem(1, "1.", "A") + wordItem(5, "i.", "B") + wordItem(2, "b.", "C") + wordItem(1, "2.", "D"))
export const wordBullets = word(wordItem(1, "·", "top") + wordItem(2, "o", "round") + wordItem(3, "§", "square") + "<p class=MsoNormal>after\nthe list<o:p></o:p></p>")
export const wordContinued = word(
  wordItem(1, "1.", "A") + "<p class=MsoListParagraphCxSpMiddle><span>more of A</span></p>"
  + wordItem(1, "2.", "B") + wordItem(2, "a.", "C") + "<p class=MsoListParagraphCxSpMiddle style='margin-left:72.0pt'>more of C</p>"
  + "<p class=MsoListParagraphCxSpMiddle>more of B</p>" + "<p class=MsoNormal style='text-indent:35.4pt'>outside</p>")
/** Some levels as paragraphs and some as lists inside lists. */
export const wordMixed = word(wordItem(1, "·", "one") + "<ul type=disc><ul type=circle><li class=MsoNormal style='mso-list:l0 level2 lfo1'>under one</li></ul></ul>" + wordItem(1, "·", "two"))

export const sheets = `<meta charset='utf-8'><google-sheets-html-origin><style type="text/css"><!--td {border: 1px solid #ccc;}br {mso-data-placement:same-cell;}--></style><table dir="ltr" border="1"><colgroup><col width="100"/><col width="100"/><col width="100"/></colgroup><tbody>
<tr style="height:21px;"><td rowspan="2" colspan="1">Region</td><td colspan="2">Sales</td></tr>
<tr style="height:21px;"><td>2024</td><td>2025</td></tr>
<tr style="height:21px;"><td>Seoul</td><td>1|2</td><td>3<br/>4</td></tr></tbody></table>`

export const excel = `<html xmlns:x="urn:schemas-microsoft-com:office:excel"><body><table border=0 width=128>
<!--StartFragment-->
 <col width=64 span=2>
 <tr height=20>
  <td height=20 colspan=2 width=128 style="mso-ignore:colspan;width:96pt">Very long
  text</td>
 </tr>
 <tr height=20>
  <td height=20>a</td>
  <td align=right>1</td>
 </tr>
 <![if supportMisalignedColumns]><tr height=0 style='display:none'><td width=64></td><td width=64></td></tr><![endif]>
<!--EndFragment-->
</table></body></html>`

const slackList = (indent: number, body: string) =>
  `<ul data-stringify-type="unordered-list" class="p-rich_text_list p-rich_text_list__bullet" data-indent="${indent}"><li data-stringify-indent="${indent}">${body}</li></ul>`
export const slack = `<meta charset="utf-8"><div class="p-rich_text_section">Said <b data-stringify-type="bold">bold</b><br aria-hidden="true"></div>${slackList(0, `one${slackList(1, `two${slackList(2, "three")}`)}`)}<div class="p-rich_text_section"><code class="c-mrkdwn__code"><b>a</b></code><code class="c-mrkdwn__code">b</code> end</div><pre class="c-mrkdwn__pre" data-stringify-type="pre"><div class="p-rich_text_block--no-overflow">line 1
line 2</div><span data-stringify-ignore="true"><button type="button" aria-label="Copy">Copy</button></span></pre>`

export const github = `<ul class="contains-task-list"><li class="task-list-item"><input type="checkbox" class="task-list-item-checkbox" disabled checked> done</li><li class="task-list-item"><p><input type="checkbox" class="task-list-item-checkbox" disabled> open</p><ul class="contains-task-list"><li class="task-list-item"><input type="checkbox" class="task-list-item-checkbox"> inner</li></ul></li></ul><div class="highlight highlight-source-js"><pre><span class="pl-k">const</span> a <span class="pl-c1">=</span> 1

a()</pre></div><table><thead><tr><th align="left">L</th><th align="right">R</th></tr></thead><tbody><tr><td>x</td><td>1</td></tr></tbody></table>`
