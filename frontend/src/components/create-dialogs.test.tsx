// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

import { CreateDocumentDialog } from "@/components/create-document-dialog"
import { CreateFolderDialog } from "@/components/create-folder-dialog"

function submit(name: string, action: string) {
  fireEvent.change(screen.getByRole("textbox"), { target: { value: name } })
  fireEvent.click(screen.getByRole("button", { name: action }))
}

function deferred() {
  let resolve!: () => void
  // The document dialog is told the path, the folder dialog nothing.
  const promise = new Promise<never>((done) => { resolve = () => done("/w/fresh.md" as never) })
  return { promise, resolve }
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

  // The field that was refused has to say so, and the reason has to be reachable
  // from it - the inline rename in the tree already does both. A live region
  // announces once; a reader who moves away and comes back to the field, or who
  // missed it, otherwise has no way to read the refusal again.
  it("marks the refused field invalid and points it at the reason", async () => {
    render(
      <CreateDocumentDialog
        open
        workspacePath="/w"
        onOpenChange={() => {}}
        onCreate={() => Promise.reject(new Error('"taken.md" already exists'))}
      />,
    )

    submit("taken.md", "Create")
    const reason = await waitFor(() => screen.getByText(/already exists/i))
    const field = screen.getByRole("textbox")

    expect(field.getAttribute("aria-invalid")).toBe("true")
    expect(field.getAttribute("aria-describedby")).toBe(reason.id)
    expect(reason.id).toBeTruthy()

    fireEvent.change(field, { target: { value: "fresh.md" } })
    expect(field.getAttribute("aria-invalid")).toBeNull()
    expect(field.getAttribute("aria-describedby")).toBeNull()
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
      <CreateDocumentDialog open workspacePath="/w" onOpenChange={onOpenChange} onCreate={() => Promise.resolve("/w/fresh.md")} />,
    )

    submit("fresh.md", "Create")

    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false))
    expect((screen.getByRole("textbox") as HTMLInputElement).value).toBe("")
  })

  it.each(["document", "folder"])("submits the %s creation at most once", async (kind) => {
    const { promise, resolve: finish } = deferred()
    const onCreate = vi.fn(() => promise)
    kind === "document"
      ? render(<CreateDocumentDialog open workspacePath="/w" onOpenChange={() => {}} onCreate={onCreate} />)
      : render(<CreateFolderDialog open parent="/w" onOpenChange={() => {}} onCreate={onCreate} />)
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "new-item" } })
    const form = screen.getByRole("textbox").closest("form")!
    fireEvent.submit(form)
    fireEvent.submit(form)
    expect(onCreate).toHaveBeenCalledOnce()
    finish()
    await waitFor(() => expect(screen.queryByText(/Creating…/)).toBeNull())
  })

  it.each(["document", "folder"])("keeps the pending %s dialog open across every dismiss gesture", async (kind) => {
    const pending = deferred()
    const onOpenChange = vi.fn()
    kind === "document"
      ? render(<CreateDocumentDialog open workspacePath="/w" onOpenChange={onOpenChange} onCreate={() => pending.promise} />)
      : render(<CreateFolderDialog open parent="/w" onOpenChange={onOpenChange} onCreate={() => pending.promise} />)
    submit("new-item", "Create")

    expect(screen.queryByRole("button", { name: "Close" })).toBeNull()
    fireEvent.keyDown(document, { key: "Escape" })
    const overlay = document.querySelector<HTMLElement>("[data-slot='dialog-overlay']")!
    fireEvent.pointerDown(overlay)
    fireEvent.pointerUp(overlay)
    fireEvent.click(overlay)
    await act(async () => { await Promise.resolve() })

    expect(onOpenChange).not.toHaveBeenCalled()
    pending.resolve()
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false))
  })

  it("ignores an old creation completion after the dialog target is replaced", async () => {
    const first = deferred()
    const second = deferred()
    const onOpenChange = vi.fn()
    const onCreate = vi.fn()
      .mockReturnValueOnce(first.promise)
      .mockReturnValueOnce(second.promise)
    const view = render(
      <CreateDocumentDialog open workspacePath="/w" onOpenChange={onOpenChange} onCreate={onCreate} />,
    )
    submit("old.md", "Create")
    view.rerender(<CreateDocumentDialog open={false} workspacePath="/w" onOpenChange={onOpenChange} onCreate={onCreate} />)
    view.rerender(<CreateDocumentDialog open workspacePath="/other" onOpenChange={onOpenChange} onCreate={onCreate} />)
    submit("current.md", "Create")

    await act(async () => { first.resolve(); await first.promise })
    expect(onOpenChange).not.toHaveBeenCalled()
    expect(screen.getByRole("textbox", { name: "Document name" })).toHaveProperty("value", "current.md")

    await act(async () => { second.resolve(); await second.promise })
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledOnce())
  })

  it("names the create fields for forms and assistive technology", () => {
    const view = render(
      <CreateDocumentDialog open workspacePath="/w" onOpenChange={() => {}} onCreate={async () => "/w/fresh.md"} />,
    )
    expect(screen.getByRole("textbox", { name: "Document name" }).getAttribute("name")).toBe("document-name")
    view.rerender(<CreateDocumentDialog open={false} workspacePath="/w" onOpenChange={() => {}} onCreate={async () => "/w/fresh.md"} />)
    view.rerender(<CreateFolderDialog open parent="/w" onOpenChange={() => {}} onCreate={async () => {}} />)
    expect(screen.getByRole("textbox", { name: "Folder name" }).getAttribute("name")).toBe("folder-name")
  })

  /** A refused name is shown back to the reader, and the name is theirs. Driven
      through this dialog in the running app with 300 characters, the unbreakable
      run pushed the message and the text field past the right edge of the window.
      The same treatment the workspace banner already uses keeps it inside. */
  it("keeps a refusal about an unbreakable name inside the dialog", async () => {
    render(
      <CreateDocumentDialog
        open
        workspacePath="/w"
        onOpenChange={() => {}}
        onCreate={() => Promise.reject(new Error(`"${"a".repeat(60)}" could not be used: file name too long`))}
      />,
    )

    submit("whatever.md", "Create")

    const alert = await waitFor(() => screen.getByRole("alert"))
    expect(alert.className).toContain("[overflow-wrap:anywhere]")
    expect(screen.getByRole("textbox").className).toContain("min-w-0")
  })

  it("starts empty, whatever was given up on the last time", () => {
    const dialog = (open: boolean) => <CreateDocumentDialog open={open} workspacePath="/w" onOpenChange={() => {}} onCreate={vi.fn()} />
    const view = render(dialog(true))
    fireEvent.change(screen.getByRole("textbox", { name: "Document name" }), { target: { value: "half a na" } })
    view.rerender(dialog(false))
    view.rerender(dialog(true))
    expect(screen.getByRole<HTMLInputElement>("textbox", { name: "Document name" }).value).toBe("")
  })
})
