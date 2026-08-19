// @vitest-environment jsdom

import { editorViewCtx, serializerCtx } from "@milkdown/kit/core"
import { describe, expect, it, vi } from "vitest"

import { createMarkdownEditor } from "@/editor/create-editor"

describe("Markdown editor", () => {
  it("renders and serializes basic GFM without custom coordinate decorations", async () => {
    const root = document.createElement("div")
    document.body.append(root)
    const source = "# Heading\n\n- first\n- second\n\n| Item | Value |\n| --- | ---: |\n| One | 1 |"
    const onChange = vi.fn()
    const editor = await createMarkdownEditor(root, source, onChange)

    expect(root.querySelector("h1")?.textContent).toBe("Heading")
    expect(root.querySelectorAll("li")).toHaveLength(2)
    expect(root.querySelectorAll("table tr")).toHaveLength(2)
    expect(editor.action((ctx) => ctx.get(serializerCtx)(ctx.get(editorViewCtx).state.doc))).toContain("| Item | Value |")
    expect(onChange).not.toHaveBeenCalled()

    await editor.destroy()
    root.remove()
  })
})
