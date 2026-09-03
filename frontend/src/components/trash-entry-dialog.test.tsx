// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

import { TrashEntryDialog } from "@/components/trash-entry-dialog"
import { ActionBusy, ActionCancelled } from "@/hooks/use-unsaved-guard"
import type { TrashTarget, WorkspaceEntry } from "@/types"

const file = (name: string): WorkspaceEntry => ({ name, path: `/w/${name}`, isDir: false }) as WorkspaceEntry

const folder = (children: WorkspaceEntry[]): WorkspaceEntry =>
  ({ name: "notes", path: "/w/notes", isDir: true, children }) as WorkspaceEntry
const target = (entry: WorkspaceEntry, identity = "01020304"): TrashTarget => ({ entry, identity })

function deferred() {
  let resolve!: () => void
  const promise = new Promise<void>((done) => { resolve = done })
  return { promise, resolve }
}

function show(entry: WorkspaceEntry, onTrash: () => Promise<void> = async () => {}) {
  render(
    <TrashEntryDialog
      target={target(entry)}
      onOpenChange={() => {}}
      onTrash={onTrash}
      displayName="Trash"
      recoverable
    />,
  )
}

describe("TrashEntryDialog", () => {
  afterEach(cleanup)

  /** The count is of what MDWN shows, and a folder holds more than that: the
      scan passes over anything beginning with a dot, symbolic links, and every
      file that is not Markdown, all of which go to Trash with the folder.
      Measured in the app on a folder of seven files - two documents, a .csv, a
      .txt, a .png, a .env and a .git - the prompt said "the 2 documents inside
      it", which is the reader's whole picture of that folder at the one moment
      it matters. The count stays, because scale is what it is for; the sentence
      stops implying the documents are all of it. */
  it("says the whole folder goes, and how many documents it knows of", () => {
    show(folder([file("a.md"), file("b.md"), folder([file("c.md")])]))

    const said = screen.getByText(/everything in it/i).textContent ?? ""
    expect(said).toContain("everything in it")
    expect(said).toContain("3 documents")
    expect(said).toContain("can be recovered")
  })

  it("counts a single document in the singular", () => {
    show(folder([file("only.md")]))

    const said = screen.getByText(/everything in it/i).textContent ?? ""
    expect(said).toContain("one document")
    expect(said).not.toContain("1 document,")
  })

  /** Cancelling the unsaved-work guard rejects the trash with ActionCancelled,
      and this dialog turned every rejection into a refusal - so the prompt read
      "Move “locked” to Trash?" with "action cancelled" under it, a lowercase
      internal string in a role=alert, presented as though the trash had failed
      when the reader had just said no. Measured in the app. reportGuardFailure
      already passes a cancellation over for the strip, and its comment says why:
      the strip and this dialog must not say different things about one event. */
  it("says nothing when the reader cancelled the action themselves", async () => {
    const onTrash = () => Promise.reject(new ActionCancelled("action cancelled"))
    show(folder([file("a.md")]), onTrash)

    fireEvent.click(screen.getByRole("button", { name: /Move to Trash/i }))
    await waitFor(() => expect(screen.getByRole("button", { name: /Move to Trash/i }).hasAttribute("disabled")).toBe(false))

    expect(screen.queryByText(/action cancelled/i)).toBeNull()
    expect(screen.queryByRole("alert")).toBeNull()
  })

  /** A cancellation that carries a sentence for the reader still shows it. */
  it("still shows the reason when another prompt was already waiting", async () => {
    const onTrash = () => Promise.reject(new ActionBusy("Nothing was started while another prompt was waiting for an answer."))
    show(folder([file("a.md")]), onTrash)

    fireEvent.click(screen.getByRole("button", { name: /Move to Trash/i }))

    await waitFor(() => expect(screen.getByRole("alert").textContent).toContain("another prompt was waiting"))
  })

  it("does not claim contents for an empty folder", () => {
    show(folder([]))

    expect(screen.getByText(/^The folder can be recovered/i)).toBeTruthy()
  })
})

/** Same shape as the name dialogs: confirming a trash that cannot happen left
    this prompt open with its reason only in the workspace banner, behind the
    dimmed overlay. Pressing the destructive button again did the same nothing. */
describe("a trash that is refused", () => {
  afterEach(cleanup)

  it("says in the prompt why nothing was moved", async () => {
    render(
      <TrashEntryDialog
        target={target(file("stuck.md"))}
        onOpenChange={() => {}}
        onTrash={() => Promise.reject(new Error("“stuck.md” couldn’t be moved to the trash"))}
        displayName="Trash"
        recoverable
      />,
    )

    fireEvent.click(screen.getByRole("button", { name: /Move to Trash/i }))

    await waitFor(() => expect(screen.getByText(/couldn’t be moved to the trash/i)).toBeTruthy())
  })

  it("still closes when the trash succeeds", async () => {
    const onOpenChange = vi.fn()
    render(
      <TrashEntryDialog
        target={target(file("gone.md"))}
        onOpenChange={onOpenChange}
        onTrash={() => Promise.resolve()}
        displayName="Trash"
        recoverable
      />,
    )

    fireEvent.click(screen.getByRole("button", { name: /Move to Trash/i }))

    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false))
  })

  it("moves an entry at most once while the request is pending", async () => {
    let finish!: () => void
    const pending = new Promise<void>((resolve) => { finish = resolve })
    const onTrash = vi.fn(() => pending)
    render(
      <TrashEntryDialog target={target(file("once.md"))} onOpenChange={() => {}} onTrash={onTrash} displayName="Trash" recoverable />,
    )
    const button = screen.getByRole("button", { name: /Move to Trash/i })
    fireEvent.click(button)
    fireEvent.click(button)
    expect(onTrash).toHaveBeenCalledOnce()
    expect(onTrash).toHaveBeenCalledWith("/w/once.md", "01020304")
    finish()
    await waitFor(() => expect(screen.queryByText(/Moving…/)).toBeNull())
  })

  it("does not dismiss a pending move through Escape or the backdrop", async () => {
    const pending = deferred()
    const onOpenChange = vi.fn()
    render(
      <TrashEntryDialog target={target(file("once.md"))} onOpenChange={onOpenChange} onTrash={() => pending.promise} displayName="Trash" recoverable />,
    )
    fireEvent.click(screen.getByRole("button", { name: /Move to Trash/i }))
    fireEvent.keyDown(document, { key: "Escape" })
    const overlay = document.querySelector<HTMLElement>("[data-slot='alert-dialog-overlay']")!
    fireEvent.pointerDown(overlay)
    fireEvent.pointerUp(overlay)
    fireEvent.click(overlay)
    await act(async () => { await Promise.resolve() })
    expect(onOpenChange).not.toHaveBeenCalled()

    pending.resolve()
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false))
  })

  it("ignores a stale Trash completion after the target changes", async () => {
    const first = deferred()
    const second = deferred()
    const onOpenChange = vi.fn()
    const onTrash = vi.fn().mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise)
    const view = render(
      <TrashEntryDialog target={target(file("old.md"), "old-id")} onOpenChange={onOpenChange} onTrash={onTrash} displayName="Trash" recoverable />,
    )
    fireEvent.click(screen.getByRole("button", { name: /Move to Trash/i }))
    view.rerender(
      <TrashEntryDialog target={target(file("current.md"), "current-id")} onOpenChange={onOpenChange} onTrash={onTrash} displayName="Trash" recoverable />,
    )
    fireEvent.click(screen.getByRole("button", { name: /Move to Trash/i }))

    await act(async () => { first.resolve(); await first.promise })
    expect(onOpenChange).not.toHaveBeenCalled()
    expect(screen.getByText(/current.md/)).toBeTruthy()

    await act(async () => { second.resolve(); await second.promise })
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledOnce())
  })

  /** Measured in the running app on a 240 character name: the title ran 1515px
      past the dialog and off the window, and neither Cancel nor Move to Trash was
      on screen - "0 of 2" buttons visible. The prompt has to stay inside itself. */
  it("shortens a name too long for its own title", () => {
    render(
      <TrashEntryDialog
        target={target(file("a".repeat(240) + ".md"))}
        onOpenChange={() => {}}
        onTrash={async () => {}}
        displayName="Trash"
        recoverable
      />,
    )

    const title = screen.getByRole("heading")
    expect(title.textContent!.length).toBeLessThan(80)
    expect(title.textContent).toContain("…")
    expect(title.textContent).toMatch(/to Trash\?$/)
  })
})
