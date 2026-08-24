// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it } from "vitest"

import { DocumentFooter } from "@/components/document-footer"

describe("DocumentFooter view switch", () => {
  afterEach(cleanup)

  it.each([
    ["source" as const, /Markdown source view\. Show formatted preview/],
    ["formatted" as const, /Formatted preview\. Show Markdown source/],
  ])("names the current and next view in %s mode", (mode, name) => {
    render(
      <DocumentFooter
        workspacePath="/w"
        documentPath="/w/note.md"
        mode={mode}
        saveState="Saved"
        onToggleMode={async () => {}}
        comparable={false}
        onCompare={() => {}}
      />,
    )

    expect(screen.getByRole("button", { name })).toBeTruthy()
  })
})
