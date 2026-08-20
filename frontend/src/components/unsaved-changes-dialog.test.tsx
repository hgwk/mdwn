// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it } from "vitest"

import { UnsavedChangesDialog } from "@/components/unsaved-changes-dialog"
import type { UnsavedAction } from "@/hooks/use-workspace"

/** The names come from the reader. One long enough is an unbreakable run, which
    is what pushed the trash prompt's buttons off the window - the same shape in
    the same kind of dialog. */
describe("the unsaved changes prompt", () => {
  afterEach(cleanup)

  it("keeps a long document name inside itself", () => {
    render(
      <UnsavedChangesDialog
        action={{
          title: "Save changes before quitting?",
          description: "Unsaved changes will otherwise be discarded.",
          documentNames: ["a".repeat(240) + ".md"],
        } as UnsavedAction}
        resolving={false}
        onResolve={() => {}}
      />,
    )

    const description = screen.getByText(/Changed:/)
    expect(description.className).toContain("[overflow-wrap:anywhere]")
  })

  it("still lists several names", () => {
    render(
      <UnsavedChangesDialog
        action={{ title: "t", description: "d", documentNames: ["one.md", "two.md"] } as UnsavedAction}
        resolving={false}
        onResolve={() => {}}
      />,
    )

    expect(screen.getByText(/one\.md, two\.md/)).toBeTruthy()
  })
})
