// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react"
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

    const description = screen.getByText(/Could not be saved:/)
    expect(description.className).toContain("[overflow-wrap:anywhere]")
  })

  it("says which documents are in the window only", () => {
    render(
      <UnsavedChangesDialog
        action={{ title: "Close without saving?", description: "", documentNames: [], goneNames: ["gone.md"] }}
        resolving={false}
        onResolve={() => {}}
      />,
    )

    expect(screen.getByText(/only copy left/).textContent)
      .toBe("No longer on disk, so the text here may be the only copy left: gone.md")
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

/** Every other prompt in the app wires Escape to its own cancel path and
    refuses it while the operation is in flight - trash, rename, move, both
    create dialogs. This one stands in front of all of them, so a reader meets
    it more often than any of them. */
describe("dismissing the unsaved changes prompt", () => {
  afterEach(cleanup)

  const action = { title: "Save changes before quitting?", description: "d", documentNames: ["one.md"] } as UnsavedAction

  it("cancels when the reader presses Escape", () => {
    const chosen: string[] = []
    render(<UnsavedChangesDialog action={action} resolving={false} onResolve={(choice) => chosen.push(choice)} />)

    fireEvent.keyDown(document, { key: "Escape" })

    expect(new Set(chosen)).toEqual(new Set(["cancel"]))
  })

  it("ignores Escape while the save it started is still running", () => {
    const chosen: string[] = []
    render(<UnsavedChangesDialog action={action} resolving onResolve={(choice) => chosen.push(choice)} />)

    fireEvent.keyDown(document, { key: "Escape" })

    expect(chosen).toEqual([])
  })

  it("says a recovery copy is enough only when all it waits for is a document still opening", () => {
    const show = (unsaved: { name: string; kept: boolean; opening?: boolean }[]) => (
      <UnsavedChangesDialog
        action={{ title: "Save changes before quitting?", description: "", documentNames: [], waiting: "can be called off" }}
        resolving unsaved={unsaved} onResolve={() => {}}
      />
    )
    const coming = { name: "slow.md", kept: true, opening: true }
    const view = render(show([coming]))
    const text = () => screen.getByText(/has not answered/).textContent
    expect(text()).toContain("once it answers, or once a recovery copy has what you typed.")
    view.rerender(show([coming, { name: "open.md", kept: true }]))
    expect(text()).toContain("once it answers. Stop Waiting")
  })

  it("offers only to stop waiting while the disk has not answered, and says what is safe", () => {
    const chosen: string[] = []
    const show = (waiting: "can be called off" | "under way") => (
      <UnsavedChangesDialog
        action={{ title: "Save changes before quitting?", description: "", documentNames: [], waiting }}
        resolving unsaved={[{ name: "kept.md", kept: true }, { name: "new.md", kept: false }]}
        onResolve={(choice) => chosen.push(choice)}
      />
    )
    const view = render(show("can be called off"))
    expect(screen.getByText(/has not answered/).textContent).toMatch(/recovery copy: kept\.md\..*only in this window: new\.md\./)
    expect(screen.getAllByRole("button").map((button) => button.textContent)).toEqual(["Stop Waiting"])
    fireEvent.click(screen.getByRole("button"))
    expect(new Set(chosen)).toEqual(new Set(["cancel"]))

    view.rerender(show("under way"))
    expect((screen.getByRole("button") as HTMLButtonElement).disabled).toBe(true)
    expect(screen.getByText(/has begun/).textContent).toContain("Force Quit")
  })
})
