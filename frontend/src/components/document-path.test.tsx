// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it } from "vitest"

import { DocumentPath } from "@/components/document-path"

describe("DocumentPath", () => {
  afterEach(cleanup)

  it("exposes one readable location without creating a navigation landmark", () => {
    const view = render(<DocumentPath workspacePath="/w" documentPath="/w/notes/daily.md" />)

    expect(screen.getByText("Open document location: notes / daily.md")).toBeTruthy()
    expect(view.container.querySelector("nav")).toBeNull()
    expect(view.container.firstElementChild?.getAttribute("title")).toBe("/w/notes/daily.md")
  })

  it("keeps the complete accessible location when the visual path is shortened", () => {
    render(<DocumentPath workspacePath="/w" documentPath="/w/a/b/c/d/e/note.md" />)

    expect(screen.getByText("Open document location: a / b / c / d / e / note.md")).toBeTruthy()
  })
})
