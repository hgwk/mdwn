// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

import { SaveAlert } from "@/components/save-alert"
import { classifyDocumentSaveFailure, type DocumentSaveIssue } from "@/lib/document-save-issue"

const path = "/w/team/note.md"
const noOpProps = {
  onResolve: () => {}, onRestore: () => {}, onRetry: () => {}, onDismiss: () => {},
}
const saveIssue = (kind: DocumentSaveIssue["kind"], extra: Partial<DocumentSaveIssue> = {}): DocumentSaveIssue => ({
  path, kind, message: `save failed: ${kind}`, ...extra,
})

afterEach(cleanup)

describe("SaveAlert with both changes", () => {
  const conflict = saveIssue("conflict", { diskContent: "disk", diskVersion: "v2", diskIdentity: "id" })

  it("offers to keep both, opening the look at them first", () => {
    const onPreviewBoth = vi.fn(), onResolve = vi.fn()
    render(<SaveAlert {...noOpProps} issue={conflict} both="ready" onPreviewBoth={onPreviewBoth} onResolve={onResolve} />)
    fireEvent.click(screen.getByRole("button", { name: "Keep both…" }))
    expect(onPreviewBoth).toHaveBeenCalledOnce()
    expect(onResolve).not.toHaveBeenCalled()
  })

  it("names the line where they meet instead", () => {
    render(<SaveAlert {...noOpProps} issue={conflict} both={{ overlapLine: 12 }} />)
    expect(screen.queryByRole("button", { name: "Keep both…" })).toBeNull()
    expect(screen.getByRole("alert").textContent).toContain("Both changes touch line 12")
  })
})

describe("SaveAlert recovery targets", () => {
  it("resolves only the conflict whose path is displayed", () => {
    const onResolve = vi.fn()
    render(
      <SaveAlert
        {...noOpProps}
        issue={saveIssue("conflict", {
          diskContent: "theirs", diskVersion: "v2", diskIdentity: "disk-id",
        })}
        issueLabel="team/note.md"
        onResolve={onResolve}
      />,
    )

    fireEvent.click(screen.getByRole("button", { name: /use the version on disk/i }))
    expect(onResolve).toHaveBeenCalledWith(path, "useDisk")
    expect(screen.getByText(/“team\/note\.md” changed on disk/i)).toBeTruthy()
  })

  it("restores only the displayed missing document", () => {
    const onRestore = vi.fn()
    render(<SaveAlert {...noOpProps} issue={saveIssue("missing")} onRestore={onRestore} />)

    fireEvent.click(screen.getByRole("button", { name: /save it again/i }))
    expect(onRestore).toHaveBeenCalledWith(path)
  })

  it.each([
    ["workspace-unavailable", "workspace folder", "notes"],
    ["workspace-missing", "no longer a folder", "notes"],
    ["parent-missing", "parent folder", "team"],
    ["workspace-replaced", "original workspace", "notes"],
    ["read-only", "read-only", undefined],
    ["locked", "open in another program", undefined],
  ] as const)("retries a %s issue for its own path", (kind, wording, locationName) => {
    const onRetry = vi.fn()
    render(
      <SaveAlert
        {...noOpProps}
        issue={saveIssue(kind, { locationName })}
        onRetry={onRetry}
      />,
    )

    expect(screen.getByText(new RegExp(wording, "i"))).toBeTruthy()
    fireEvent.click(screen.getByRole("button", { name: /retry save/i }))
    expect(onRetry).toHaveBeenCalledWith(path)
    expect(screen.queryByRole("button", { name: /save it again/i })).toBeNull()
  })

  it("uses a grammatical fallback when the missing parent name is unavailable", () => {
    render(<SaveAlert {...noOpProps} issue={saveIssue("parent-missing")} />)
    expect(screen.getByText(/because a parent folder is missing\./i)).toBeTruthy()
  })

  it("can dismiss a retryable issue without changing its target", () => {
    const onDismiss = vi.fn()
    render(<SaveAlert {...noOpProps} issue={saveIssue("read-only")} onDismiss={onDismiss} />)
    fireEvent.click(screen.getByRole("button", { name: /dismiss/i }))
    expect(onDismiss).toHaveBeenCalledWith(path)
  })
})

describe("SaveAlert message contracts", () => {
  it("does not reinterpret a deleted-file operation error as a folder issue", () => {
    render(
      <SaveAlert
        {...noOpProps}
        issue={null}
        actionError={'Error: "note.md" is no longer in this workspace'}
      />,
    )

    expect(screen.getByText(/note\.md.*no longer in this workspace/i)).toBeTruthy()
    expect(screen.queryByText(/parent folder|recreate the folder/i)).toBeNull()
  })

  it("shows a recreated-file detail once without repeating the conflict contract", () => {
    render(
      <SaveAlert
        {...noOpProps}
        issue={saveIssue("conflict", {
          message: '"note.md" changed on disk since it was opened',
          detail: "a file exists there again",
          diskContent: "theirs",
          diskVersion: "v2",
          diskIdentity: "disk-id",
        })}
      />,
    )

    expect(screen.getAllByText(/changed on disk/i)).toHaveLength(1)
    expect(screen.getAllByText(/a file exists there again/i)).toHaveLength(1)
  })

  it("keeps an unavailable workspace permission remedy visible", () => {
    render(
      <SaveAlert
        {...noOpProps}
        issue={saveIssue("workspace-unavailable", {
          locationName: "notes", detail: "permission denied",
        })}
      />,
    )

    expect(screen.getByText(/restore access/i)).toBeTruthy()
    expect(screen.getByText(/permission denied/i)).toBeTruthy()
  })

  it("keeps the refused action visible beside the save cause", () => {
    render(
      <SaveAlert
        {...noOpProps}
        issue={saveIssue("read-only")}
        actionError='“note.md” could not be saved, so it was not duplicated.'
      />,
    )

    expect(screen.getByText(/document or its folder is read-only/i)).toBeTruthy()
    // Every other retryable kind tells the reader to act and then retry -
    // reconnect, recreate, put back, close it there. This one covers a file
    // flagged read-only and a folder whose permissions refused the write, and
    // both need something changed outside MDWN first, so it says so too.
    expect(screen.getByText(/then retry/i)).toBeTruthy()
    expect(screen.getByText(/was not duplicated/i)).toBeTruthy()
  })

  it("uses a quiet standing note until an actual failure exists", () => {
    const view = render(<SaveAlert {...noOpProps} issue={null} readOnlyName="locked.md" />)
    expect(screen.getByRole("status")).toBeTruthy()

    view.rerender(
      <SaveAlert {...noOpProps} issue={saveIssue("generic", { message: "permission denied" })} readOnlyName="locked.md" />,
    )
    expect(screen.getByRole("alert")).toBeTruthy()
    expect(screen.queryByText(/locked\.md.*read-only/i)).toBeNull()
  })

  it("renders nothing when there is nothing to report", () => {
    const { container } = render(<SaveAlert {...noOpProps} issue={null} />)
    expect(container.firstChild).toBeNull()
  })
})

describe("SaveAlert busy accessibility", () => {
  it("marks the alert busy, disables recovery, and announces the target", () => {
    render(
      <SaveAlert
        {...noOpProps}
        issue={saveIssue("parent-missing", { locationName: "team" })}
        issueLabel="division/team/a-very-long-document-name-that-must-wrap.md"
        busy
      />,
    )

    const alert = screen.getByRole("alert")
    const progress = screen.getByRole("status")
    expect(alert.getAttribute("aria-busy")).toBe("true")
    expect(screen.getByRole("button", { name: /retrying/i }).hasAttribute("disabled")).toBe(true)
    expect(progress.textContent).toMatch(/working on division\/team/i)
    expect(alert.contains(progress)).toBe(false)
    expect(screen.getByTitle(path).className).toContain("[overflow-wrap:anywhere]")
  })
})

/** The banner names the document, then the backend detail named it again, in a
    different pair of quotes: “note.md” could not be saved. "note.md" cannot be
    written here. The guard against repeating it only caught a detail that was
    the whole headline word for word, so every other generic failure said the
    name twice. */
describe("the generic detail beside a headline that already named the document", () => {
  it("does not say the name a second time", () => {
    render(
      <SaveAlert
        {...noOpProps}
        issue={saveIssue("generic", { message: '"note.md" cannot be written here' })}
        issueLabel="team/note.md"
      />,
    )
    const banner = screen.getByRole("alert")
    expect(banner.textContent).toContain("could not be saved")
    expect(banner.textContent).toContain("Cannot be written here")
    expect(banner.textContent?.match(/note\.md/g) ?? []).toHaveLength(1)
  })

  it("keeps a detail that names a different document whole", () => {
    render(
      <SaveAlert
        {...noOpProps}
        issue={saveIssue("generic", { message: '"other.md" cannot be written here' })}
        issueLabel="team/note.md"
      />,
    )
    const banner = screen.getByRole("alert")
    expect(banner.textContent).toContain('"other.md" cannot be written here')
  })

  it("keeps a detail that does not open with a name", () => {
    render(
      <SaveAlert
        {...noOpProps}
        issue={saveIssue("generic", { message: "permission denied" })}
        issueLabel="team/note.md"
      />,
    )
    expect(screen.getByRole("alert").textContent).toContain("permission denied")
  })
})

/** Both strips are siblings in app.tsx and can be on screen at once, so their
    controls are in one list. The operation strip names what its X closes -
    "Dismiss action error" - and this one said only "Dismiss", which in that list
    is two dismiss buttons where one of them does not say what it dismisses. */
describe("the dismiss control's name", () => {
  it("says it is the save failure being dismissed", () => {
    render(<SaveAlert {...noOpProps} issue={saveIssue("generic")} issueLabel="team/note.md" />)

    expect(screen.getByRole("button", { name: "Dismiss save failure" })).toBeTruthy()
  })

  it("says it is the action error when that is what the strip is showing", () => {
    render(<SaveAlert {...noOpProps} issue={null} actionError="the folder list could not be refreshed" />)

    expect(screen.getByRole("button", { name: "Dismiss action error" })).toBeTruthy()
  })

  it("names it on the retryable strip too", () => {
    render(<SaveAlert {...noOpProps} issue={saveIssue("read-only")} issueLabel="team/note.md" />)

    expect(screen.getByRole("button", { name: "Dismiss save failure" })).toBeTruthy()
  })
})

/** Driven through the real classifier rather than a hand-written message,
    because that is the only way this can go wrong. reasonOnly takes the
    backend's leading name off a reason whose headline already named the
    document, and it finds that name with readGoQuotedName - which only reads
    Go's straight quotes. Every other sentence in these strips uses curly ones,
    so the two styles look like an oversight worth tidying; tidying them puts the
    double-naming back, and the tests that would have caught it pinned the
    quote character in a different file, not this behaviour. Making the quotes
    curly left all 23 of these passing. */
describe("a reason that opens with the name the headline already said", () => {
  it("says the document once", () => {
    const issue = classifyDocumentSaveFailure(path, new Error('"note.md" ran out of room on the disk'))

    render(<SaveAlert {...noOpProps} issue={issue} issueLabel="team/note.md" />)

    const said = screen.getByRole("alert").textContent ?? ""
    expect(said).toContain("Ran out of room on the disk")
    expect(said.match(/note\.md/g) ?? []).toHaveLength(1)
  })

  /** The banner can be reporting a failure that belongs to a different
      document, and there the name is the only thing saying so. */
  it("keeps a name that is not the one in the headline", () => {
    const issue = classifyDocumentSaveFailure(path, new Error('"other.md" ran out of room on the disk'))

    render(<SaveAlert {...noOpProps} issue={issue} issueLabel="team/note.md" />)

    expect(screen.getByRole("alert").textContent).toContain("other.md")
  })
})

