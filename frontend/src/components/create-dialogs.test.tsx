// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

import { CreateDocumentDialog } from "@/components/create-document-dialog"
import { CreateFolderDialog } from "@/components/create-folder-dialog"

function submit(name: string, action: string) {
  fireEvent.change(screen.getByRole("textbox"), { target: { value: name } })
  fireEvent.click(screen.getByRole("button", { name: action }))
}

/** Same shape as the rename dialog: a refusal reported only through the
    workspace banner sits behind this modal's dimmed overlay, so submitting left
    the dialog open saying nothing and pressing Create again did the same
    nothing. */
describe("the create dialogs", () => {
  afterEach(cleanup)

  it("says in the document dialog why the name was refused", async () => {
    render(
      <CreateDocumentDialog
        open
        workspacePath="/w"
        onOpenChange={() => {}}
        onCreate={() => Promise.reject(new Error('"taken.md" already exists'))}
      />,
    )

    submit("taken.md", "Create")

    await waitFor(() => expect(screen.getByText(/already exists/i)).toBeTruthy())
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "fresh.md" } })
    expect(screen.queryByText(/already exists/i)).toBeNull()
  })

  it("says in the folder dialog why the name was refused", async () => {
    render(
      <CreateFolderDialog
        open
        parent="/w"
        onOpenChange={() => {}}
        onCreate={() => Promise.reject(new Error('"drafts" cannot be created here'))}
      />,
    )

    submit("drafts", "Create")

    await waitFor(() => expect(screen.getByText(/cannot be created here/i)).toBeTruthy())
  })

  it("still closes and clears on a creation that succeeds", async () => {
    const onOpenChange = vi.fn()
    render(
      <CreateDocumentDialog open workspacePath="/w" onOpenChange={onOpenChange} onCreate={() => Promise.resolve()} />,
    )

    submit("fresh.md", "Create")

    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false))
    expect((screen.getByRole("textbox") as HTMLInputElement).value).toBe("")
  })
})
