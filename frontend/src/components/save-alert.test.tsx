// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it } from "vitest"

import { SaveAlert } from "@/components/save-alert"

describe("SaveAlert", () => {
  afterEach(cleanup)

  it("offers both ways out when the file changed on disk", () => {
    render(
      <SaveAlert
        error={'Error: "note.md" changed on disk since it was opened'}
        conflict={{ path: "/w/note.md", diskContent: "theirs", diskVersion: "v2" }}
        missingPath={null}
        onResolve={() => {}}
        onRestore={() => {}}
        onDismiss={() => {}}
      />,
    )

    expect(screen.getByRole("button", { name: /keep my version/i })).toBeTruthy()
    expect(screen.getByRole("button", { name: /use the version on disk/i })).toBeTruthy()
  })

  it("offers to write the buffer back when the file is gone", () => {
    render(
      <SaveAlert
        error={'Error: "note.md" is no longer on disk'}
        conflict={null}
        missingPath="/w/note.md"
        onResolve={() => {}}
        onRestore={() => {}}
        onDismiss={() => {}}
      />,
    )

    expect(screen.getByText(/no longer on disk/i)).toBeTruthy()
    expect(screen.getByRole("button", { name: /save it again/i })).toBeTruthy()
  })

  it("keeps a restore failure visible without repeating the missing-file notice", () => {
    render(
      <SaveAlert
        error={'Error: "note.md" is read-only'}
        actionError={'Error: "note.md" could not be restored'}
        conflict={null}
        missingPath="/w/note.md"
        onResolve={() => {}}
        onRestore={() => {}}
        onDismiss={() => {}}
      />,
    )

    expect(screen.getByText(/no longer on disk/i)).toBeTruthy()
    expect(screen.getByText(/is read-only/i)).toBeTruthy()
    expect(screen.getByText(/could not be restored/i)).toBeTruthy()
    expect(screen.getAllByText(/no longer on disk/i)).toHaveLength(1)
  })

  it("keeps a conflict follow-up failure visible without repeating the conflict notice", () => {
    render(
      <SaveAlert
        error={'Error: "note.md" changed on disk since it was opened'}
        actionError={'Error: "note.md" is locked'}
        conflict={{ path: "/w/note.md", diskContent: "theirs", diskVersion: "v2" }}
        missingPath={null}
        onResolve={() => {}}
        onRestore={() => {}}
        onDismiss={() => {}}
      />,
    )

    expect(screen.getByText(/changed on disk since/i)).toBeTruthy()
    expect(screen.getByText(/is locked/i)).toBeTruthy()
    expect(screen.getAllByText(/changed on disk/i)).toHaveLength(1)
  })

  it("keeps the recreated-file detail attached to a conflict refusal", () => {
    render(
      <SaveAlert
        error={'Error: "note.md" changed on disk since it was opened: a file exists there again'}
        conflict={{ path: "/w/note.md", diskContent: "theirs", diskVersion: "v2" }}
        missingPath={null}
        onResolve={() => {}}
        onRestore={() => {}}
        onDismiss={() => {}}
      />,
    )

    expect(screen.getByText(/a file exists there again/i)).toBeTruthy()
  })

  it("shows a plain failure message when there is no conflict", () => {
    render(<SaveAlert error="Error: permission denied" conflict={null} missingPath={null} onResolve={() => {}} onRestore={() => {}} onDismiss={() => {}} />)

    expect(screen.getByText(/permission denied/i)).toBeTruthy()
    expect(screen.queryByRole("button", { name: /keep my version/i })).toBeNull()
  })

  it("renders nothing when there is nothing to report", () => {
    const { container } = render(<SaveAlert error={null} conflict={null} missingPath={null} onResolve={() => {}} onRestore={() => {}} onDismiss={() => {}} />)

    expect(container.firstChild).toBeNull()
  })

  it("warns before the first save that a document is read-only", () => {
    render(
      <SaveAlert
        error={null}
        conflict={null}
        missingPath={null}
        readOnlyName="locked.md"
        onResolve={() => {}}
        onRestore={() => {}}
        onDismiss={() => {}}
      />,
    )

    // A folder that takes no new entries stops the save just as surely as a
    // read-only document, and the note now covers both, so it names the document
    // and the reason separately rather than calling the file itself locked.
    expect(screen.getByText(/“locked.md” cannot be saved/i)).toBeTruthy()
    expect(screen.getByText(/the document or its folder is read-only/i)).toBeTruthy()
  })

  it("prefers a real failure over the read-only note", () => {
    render(
      <SaveAlert
        error="Error: something else broke"
        conflict={null}
        missingPath={null}
        readOnlyName="locked.md"
        onResolve={() => {}}
        onRestore={() => {}}
        onDismiss={() => {}}
      />,
    )

    expect(screen.getByText(/something else broke/i)).toBeTruthy()
    expect(screen.queryByText(/is read-only/i)).toBeNull()
  })

  it("shows why an action was refused alongside the failure that caused it", () => {
    render(
      <SaveAlert
        error='"locked.md" is read-only'
        actionError='“locked.md” could not be saved, so it was not duplicated.'
        conflict={null}
        missingPath={null}
        onResolve={() => {}}
        onRestore={() => {}}
        onDismiss={() => {}}
      />,
    )

    expect(screen.getByText(/is read-only/i)).toBeTruthy()
    expect(screen.getByText(/was not duplicated/i)).toBeTruthy()
  })

  it("does not repeat the same sentence twice", () => {
    render(
      <SaveAlert
        error='"locked.md" is read-only'
        actionError='"locked.md" is read-only'
        conflict={null}
        missingPath={null}
        onResolve={() => {}}
        onRestore={() => {}}
        onDismiss={() => {}}
      />,
    )

    expect(screen.getAllByText(/is read-only/i)).toHaveLength(1)
  })

  it("reports a refusal that stands on its own", () => {
    render(
      <SaveAlert
        error={null}
        actionError="This folder could not be created here."
        conflict={null}
        missingPath={null}
        onResolve={() => {}}
        onRestore={() => {}}
        onDismiss={() => {}}
      />,
    )

    expect(screen.getByText(/could not be created here/i)).toBeTruthy()
    // The read-only sentence belongs to a document, and there is none here.
    expect(screen.queryByText(/is read-only/i)).toBeNull()
  })

  it("puts a refusal ahead of the standing read-only note", () => {
    render(
      <SaveAlert
        error={null}
        actionError='“locked.md” could not be saved, so it was not duplicated.'
        conflict={null}
        missingPath={null}
        readOnlyName="locked.md"
        onResolve={() => {}}
        onRestore={() => {}}
        onDismiss={() => {}}
      />,
    )

    expect(screen.getByText(/was not duplicated/i)).toBeTruthy()
  })
})

/** A save whose folder vanished used to be a dead end: `"sub" is no longer in
    this workspace` with nothing but Dismiss, while the file-vanished case right
    beside it says the edit is the only copy left and offers to write it again.
    From the reader's side both are the same situation. Verified in the running
    app: once the folder is back, the next keystroke turns this into the
    file-missing offer, and Save it again writes the text out intact. */
describe("a save whose folder has gone", () => {
  afterEach(cleanup)

  it("says the edit is still held and how to get the save back", () => {
    render(
      <SaveAlert
        error={'Error: "sub" is no longer in this workspace'}
        conflict={null}
        missingPath={null}
        onResolve={() => {}}
        onRestore={() => {}}
        onDismiss={() => {}}
      />,
    )

    expect(screen.getByText(/your edit is the only copy left/i)).toBeTruthy()
    expect(screen.getByText(/recreate the folder/i)).toBeTruthy()
    expect(screen.getByText(/“sub”/)).toBeTruthy()
  })

  it("leaves any other refusal exactly as it was", () => {
    render(
      <SaveAlert
        error={'Error: "note.md" cannot be written here'}
        conflict={null}
        missingPath={null}
        onResolve={() => {}}
        onRestore={() => {}}
        onDismiss={() => {}}
      />,
    )

    expect(screen.getByText(/cannot be written here/i)).toBeTruthy()
    expect(screen.queryByText(/recreate the folder/i)).toBeNull()
    expect(screen.getByRole("button", { name: "Dismiss" })).toBeTruthy()
  })
})

/** Until the save path reported it, this phrase only ever went to the startup
    reopen, which silently forgets the workspace - so it was never written as a
    sentence for a reader. It is now what you see when the workspace folder is
    renamed in Finder or its drive is unplugged with a document open. Verified in
    the running app: put the folder back, type one character, and the edit is
    written out intact. */
describe("a save whose workspace has gone", () => {
  afterEach(cleanup)

  it("names the workspace and says the edit is still held", () => {
    render(
      <SaveAlert
        error="Error: workspace folder is missing: notes"
        conflict={null}
        missingPath={null}
        onResolve={() => {}}
        onRestore={() => {}}
        onDismiss={() => {}}
      />,
    )

    expect(screen.getByText(/your edit is the only copy left/i)).toBeTruthy()
    expect(screen.getByText(/“notes”/)).toBeTruthy()
    expect(screen.getByText(/put the folder back/i)).toBeTruthy()
    expect(screen.queryByText(/workspace folder is missing:/i)).toBeNull()
  })

  it("does not mistake a folder inside the workspace for the workspace", () => {
    render(
      <SaveAlert
        error={'Error: "sub" is no longer in this workspace'}
        conflict={null}
        missingPath={null}
        onResolve={() => {}}
        onRestore={() => {}}
        onDismiss={() => {}}
      />,
    )

    expect(screen.getByText(/recreate the folder/i)).toBeTruthy()
    expect(screen.queryByText(/put the folder back/i)).toBeNull()
  })
})
