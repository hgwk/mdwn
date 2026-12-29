import { markdown } from "@codemirror/lang-markdown"
import { ensureSyntaxTree } from "@codemirror/language"
import { EditorState } from "@codemirror/state"
import { expect, it } from "vitest"

import { markdownSyntax } from "@/editor/markdown-syntax"

function nodes(doc: string) {
  const state = EditorState.create({ doc, extensions: markdown({ extensions: markdownSyntax }) })
  const found: string[] = []
  ensureSyntaxTree(state, doc.length, 5000)!.iterate({ enter: (node) => { found.push(`${node.name}:${doc.slice(node.from, node.to)}`) } })
  return found.slice(1)
}

it("reads a heading whose hashes are followed by a tab", () => {
  expect(nodes("words\n##\tA *b* ##\n")).toEqual([
    "Paragraph:words", "ATXHeading2:##\tA *b* ##", "HeaderMark:##", "Emphasis:*b*", "EmphasisMark:*", "EmphasisMark:*", "HeaderMark:##",
  ])
})

it("leaves seven hashes, and what is set in as code, as they were", () => {
  expect(nodes("#######\tA").join()).not.toContain("ATXHeading")
  expect(nodes("    #\tA").join()).not.toContain("ATXHeading")
})
