// @vitest-environment jsdom
import { ensureSyntaxTree } from "@codemirror/language"
import { EditorState } from "@codemirror/state"
import { EditorView } from "@codemirror/view"
import { afterEach, describe, expect, it } from "vitest"

import { markdownWriting } from "@/editor/markdown-writing"

function tagsIn(doc: string) {
  const view = new EditorView({ parent: document.body, state: EditorState.create({ doc, extensions: markdownWriting() }) })
  ensureSyntaxTree(view.state, doc.length)
  view.dispatch({})
  return [...view.contentDOM.querySelectorAll(".cm-md-tag")].map((tag) => tag.textContent)
}

describe("tags", () => {
  afterEach(() => { document.body.innerHTML = "" })

  it("marks a tag, a nested one, and one in Korean", () => {
    expect(tagsIn("Plan #todo and #project/mdwn and #할일\n")).toEqual(["#todo", "#project/mdwn", "#할일"])
  })

  it("leaves headings, numbers, code, addresses and words with a hash inside alone", () => {
    expect(tagsIn("# Heading\n\nissue #12, `#code`, [x](https://a.dev/#frag), C#sharp\n")).toEqual([])
  })
})
