// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react"
import { afterEach, describe, expect, it } from "vitest"

import { SourceMarkdownEditor } from "@/components/source-markdown-editor"

const text = (container: HTMLElement) =>
  [...container.querySelectorAll(".cm-line")].map((line) => line.textContent).join("|")

/** A file written on two platforms can hold both endings. MDWN reads the
    dominant one as the separator and keeps the other as a character in the line,
    which is right - the bytes are the reader's, and opening one leaves the file
    untouched, measured in the running app. But a newline inside a line is drawn
    by the browser as an ordinary space, so "unix line\nmac-crlf" read as "unix
    line mac-crlf": a byte the reader cannot see, in a document whose whole promise
    is that every byte stays as typed. Selecting across it drops it silently. */
describe("characters that would otherwise be invisible", () => {
  afterEach(cleanup)

  it("marks a stray newline left inside a CRLF line", () => {
    const view = render(
      <SourceMarkdownEditor documentSession={1} content={"# Mixed\r\nunix line\nmac-crlf\r\n"} onChange={() => {}} />,
    )

    const marks = view.container.querySelectorAll(".cm-specialChar")
    expect(marks.length).toBe(1)
    // Drawn as U+2424, the symbol for a newline, so there is something to see
    // where there was a space. The line's own text is otherwise untouched.
    expect(marks[0].textContent).toBe("\u2424")
    expect(text(view.container)).toBe("# Mixed|unix line\u2424mac-crlf|")
  })

  // The bytes themselves are already guarded next door, in the cases that pin no
  // edit being reported for CRLF, LF and bare CR documents and mixed endings
  // surviving an external replacement. This file is only about seeing them.
  it("leaves an ordinary document unmarked", () => {
    const view = render(
      <SourceMarkdownEditor documentSession={1} content={"# Plain\n\ntext with spaces\n"} onChange={() => {}} />,
    )

    expect(view.container.querySelectorAll(".cm-specialChar").length).toBe(0)
  })
})
