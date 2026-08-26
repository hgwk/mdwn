// @vitest-environment node
import { readFileSync } from "node:fs"
import { describe, expect, it } from "vitest"

import { PREVIEW_BLOCKS_CLASS, PREVIEW_DOCUMENT_CLASS, PREVIEW_PANE_CLASS } from "@/editor/preview-markup"

const stylesheet = readFileSync(new URL("../styles/editor.css", import.meta.url), "utf8")

/** The stylesheet cannot import a name, so it is the one reader of these that can
    fall out of step in silence. The position memory already did exactly that: it
    looked for a class the previous renderer happened to produce, the renderer
    changed, and every document opened at the top with nothing to show it. */
describe("what the stylesheet draws and what the preview produces", () => {
  it("draws the pane the preview is built into", () => {
    expect(stylesheet).toContain(`.${PREVIEW_PANE_CLASS} `)
  })

  it("draws the document inside it", () => {
    expect(stylesheet).toContain(`.${PREVIEW_DOCUMENT_CLASS} `)
  })

  /** Named after the library that used to build the document, and it outlived
      that library by a whole swap. Nothing may go back to it. */
  it("has nothing left named after a renderer that is gone", () => {
    expect(stylesheet).not.toContain("milkdown")
    expect(stylesheet).not.toContain("ProseMirror")
  })

  /** The blocks class is on the element the renderer makes, so the selector is
      built from it rather than written out twice. */
  it("builds the block selector from the class it is on", () => {
    expect(PREVIEW_BLOCKS_CLASS).not.toContain(".")
  })
})
