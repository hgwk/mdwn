// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it } from "vitest"

import { SaveAlert } from "@/components/save-alert"

describe("SaveAlert", () => {
  afterEach(cleanup)

  it("offers both ways out when the file changed on disk", () => {
    render(
      <SaveAlert
        error="Error: document changed on disk"
        conflict={{ path: "/w/note.md", diskContent: "theirs", diskVersion: "v2" }}
        onResolve={() => {}}
        onDismiss={() => {}}
      />,
    )

    expect(screen.getByRole("button", { name: /keep my version/i })).toBeTruthy()
    expect(screen.getByRole("button", { name: /use the version on disk/i })).toBeTruthy()
  })

  it("shows a plain failure message when there is no conflict", () => {
    render(<SaveAlert error="Error: permission denied" conflict={null} onResolve={() => {}} onDismiss={() => {}} />)

    expect(screen.getByText(/permission denied/i)).toBeTruthy()
    expect(screen.queryByRole("button", { name: /keep my version/i })).toBeNull()
  })

  it("renders nothing when there is nothing to report", () => {
    const { container } = render(<SaveAlert error={null} conflict={null} onResolve={() => {}} onDismiss={() => {}} />)

    expect(container.firstChild).toBeNull()
  })
})
