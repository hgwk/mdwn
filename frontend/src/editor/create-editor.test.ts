// @vitest-environment jsdom

import { describe, expect, it } from "vitest"

import { createMarkdownPreview } from "@/editor/create-editor"

describe("Markdown preview", () => {
  it("renders basic GFM as a read-only document", async () => {
    const root = document.createElement("div")
    document.body.append(root)
    const source = "# Heading\n\n- first\n- second\n\n| Item | Value |\n| --- | ---: |\n| One | 1 |"
    const preview = await createMarkdownPreview(root, source)

    expect(root.querySelector("h1")?.textContent).toBe("Heading")
    expect(root.querySelectorAll("li")).toHaveLength(2)
    expect(root.querySelectorAll("table tr")).toHaveLength(2)
    expect(root.querySelector("[contenteditable='false']")).not.toBeNull()
    expect(root.querySelector("[aria-readonly='true']")?.getAttribute("role")).toBe("document")

    await preview.destroy()
    root.remove()
  })

  it("updates the rendering while retaining the literal source", async () => {
    const root = document.createElement("div")
    const preview = await createMarkdownPreview(root, "* first")

    preview.update("## Latest\n\nA line with  \na hard break.\n")

    expect(root.querySelector("h2")?.textContent).toBe("Latest")
    expect(preview.source).toBe("## Latest\n\nA line with  \na hard break.\n")
    await preview.destroy()
  })
})
