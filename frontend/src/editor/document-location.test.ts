import { describe, expect, it } from "vitest"

import { imageSource } from "@/editor/document-location"

const here = { workspacePath: "/w", documentPath: "/w/notes/today.md" }

describe("where an embedded picture is drawn from", () => {
  it.each([
    ["dot.png", "/workspace-image/notes/dot.png"],
    ["../assets/a b.png", "/workspace-image/assets/a%20b.png"],
    ["/assets/top.png", "/workspace-image/assets/top.png"],
    ["<pic (1).png>", "/workspace-image/notes/pic%20(1).png"],
    ["https://example.com/a.png", "https://example.com/a.png"],
  ])("draws %s from %s", (src, expected) => {
    expect(imageSource(src, here)).toBe(expected)
  })

  it.each(["../../outside.png", "file:///etc/x.png", "javascript:alert(1)", "//host/a.png"])(
    "draws nothing for %s", (src) => {
      expect(imageSource(src, here)).toBeNull()
    },
  )

  it("draws nothing from a file when the document's place is not known", () => {
    expect(imageSource("dot.png", null)).toBeNull()
  })
})
