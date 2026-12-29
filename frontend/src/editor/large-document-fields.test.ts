import { markdown } from "@codemirror/lang-markdown"
import { ensureSyntaxTree } from "@codemirror/language"
import { EditorState } from "@codemirror/state"
import { EditorView } from "@codemirror/view"
import { describe, expect, it } from "vitest"

import { linkReferences } from "@/editor/link-references"
import { liveTables } from "@/editor/live-preview-tables"
import { markdownSyntax } from "@/editor/markdown-syntax"

const stateOf = (doc: string) => EditorState.create({ doc, extensions: [markdown({ extensions: markdownSyntax }), liveTables()] })
/** Parsed to its end, and told to the fields as the editor tells them. */
const parsed = (state: EditorState) => {
  ensureSyntaxTree(state, state.doc.length, 5000)
  return state.update({}).state
}
const tablesDrawn = (state: EditorState) => state.facet(EditorView.decorations).flatMap((set) => {
  const found: string[] = []
  if (typeof set !== "function") set.between(0, state.doc.length, (from, to, { spec }) => {
    const { table: { text, lead, quote }, references } = spec.widget
    found.push(JSON.stringify([from, to, text, lead, quote, [...references]]))
  })
  return found
})
const table = "| a | b |\n| - | - |\n| 1 | 2 |\n"
const parts = [
  table, "para\n", "\n", "\n", "- item\n  - deeper\n", "- item\n\n  | c | d |\n  | - | - |\n  | 3 | 4 |\n",
  "> | q | r |\n> | - | - |\n> | 5 | 6 |\n", "> [!note] title\n> | q | r |\n> | - | - |\n", "```\n", "~~~\n", "[ref]: https://a.example\n", "[ref]: https://b.example\n", "[^1]: note\n", "    | x | y |\n",
]
const typed = ["x", "|", "\n", "\n\n", " ", "  ", "> ", "- ", "`", "```", "~~~", "[ref]:", " https://c.example", "| - | - |", ...parts]

/** The fields read again only what an edit could have changed; what they hold
    has to be what reading the whole document would find. */
describe("tables and link definitions after an edit", () => {
  it("are what the whole document read afresh holds", () => {
    let seed = 11
    const random = (below: number) => (seed = (seed * 48271) % 2147483647) % below
    let tables = 0, definitions = 0
    for (let round = 0; round < 60; round += 1) {
      let state = parsed(stateOf(Array.from({ length: 12 + random(20) }, () => parts[random(parts.length)]).join("")))
      for (let step = 0; step < 15; step += 1) {
        const from = random(state.doc.length + 1)
        const to = random(2) ? from : Math.min(state.doc.length, from + random(12))
        state = parsed(state.update({ changes: { from, to, insert: random(4) ? typed[random(typed.length)] : "" } }).state)
        const fresh = parsed(stateOf(state.doc.toString()))
        const expected = tablesDrawn(fresh)
        expect(tablesDrawn(state)).toEqual(expected)
        expect([...state.field(linkReferences)]).toEqual([...fresh.field(linkReferences)])
        tables += expected.length
        definitions += fresh.field(linkReferences).size
      }
    }
    expect(tables).toBeGreaterThan(500)
    expect(definitions).toBeGreaterThan(200)
  })
})
