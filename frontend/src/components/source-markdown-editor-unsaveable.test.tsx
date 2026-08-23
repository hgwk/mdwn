// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react"
import { afterEach, describe, expect, it } from "vitest"

import { MarkdownEditor } from "@/components/markdown-editor"
import { SourceMarkdownEditor } from "@/components/source-markdown-editor"

function hintOf(container: HTMLElement) {
  const content = container.querySelector<HTMLElement>(".cm-content")!
  const id = content.getAttribute("aria-describedby")!
  return document.getElementById(id)?.textContent ?? ""
}

/** A document whose file or folder is read-only can still be typed into - that is
    deliberate, so the text can be worked with and saved once the permission is
    fixed - but it cannot be saved as it stands. The alert strip says so in a
    role=status region, which announces once and not again when focus arrives in
    the editor. Measured in the running app: focused in a chmod 444 document, the
    editor's description was "Press Escape to leave the editor." and nothing else,
    so a reader could type into it having never been told. */
describe("what the editor says about a document it cannot save", () => {
  afterEach(cleanup)

  it("says so in its description, before the way out", () => {
    const view = render(
      <SourceMarkdownEditor documentSession={1} content="text" onChange={() => {}} cannotSave />,
    )

    expect(hintOf(view.container)).toBe(
      "This document cannot be saved: it or its folder is read-only. Press Escape to leave the editor.",
    )
  })

  it("says only the way out when the document can be saved", () => {
    const view = render(
      <SourceMarkdownEditor documentSession={1} content="text" onChange={() => {}} />,
    )

    expect(hintOf(view.container)).toBe("Press Escape to leave the editor.")
  })

  // The state lives on the document and is read at the top of the app, so the
  // hop in between has to carry it. There is no whole-app render test to pin the
  // top of that chain, so this covers the part that can be.
  it("is carried through the editor that chooses the mode", () => {
    const view = render(
      <MarkdownEditor documentSession={1} content="text" onChange={() => {}} mode="source" cannotSave />,
    )

    expect(hintOf(view.container)).toContain("cannot be saved")
  })

  // Saying it is not the same as forbidding it: the text stays editable so it can
  // be copied out, or saved after the permission is changed.
  it("leaves the text editable", () => {
    const view = render(
      <SourceMarkdownEditor documentSession={1} content="text" onChange={() => {}} cannotSave />,
    )

    expect(view.container.querySelector(".cm-content")?.getAttribute("contenteditable")).toBe("true")
  })
})
