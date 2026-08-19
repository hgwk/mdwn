// @vitest-environment jsdom
import { editorViewCtx, serializerCtx } from "@milkdown/kit/core"
import { describe, expect, it } from "vitest"

import { createMarkdownEditor } from "@/editor/create-editor"

/** MDWN's product boundary: the bytes on disk are the source of truth, so
    opening a file and editing it must not reformat the parts you did not
    touch. */
async function roundTrip(source: string) {
  const root = document.createElement("div")
  document.body.append(root)
  const editor = await createMarkdownEditor(root, source, () => {})
  return editor.action((ctx) => ctx.get(serializerCtx)(ctx.get(editorViewCtx).state.doc))
}

describe("markdown round-trip fidelity", () => {
  it("preserves the author's own formatting", async () => {
    const source = "# Title\n\n* first\n* second\n\nA line with  \na hard break.\n"
    expect(await roundTrip(source)).toBe(source)
  })
})
