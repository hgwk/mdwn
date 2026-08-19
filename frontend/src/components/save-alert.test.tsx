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

    expect(screen.getByText(/“locked.md” is read-only/i)).toBeTruthy()
    expect(screen.getByText(/cannot be saved/i)).toBeTruthy()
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
