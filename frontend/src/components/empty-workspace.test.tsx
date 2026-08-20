// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

import { EmptyWorkspace } from "@/components/empty-workspace"

/** A frameless macOS window has no title bar, so the only thing that moves it is
    a region declaring --wails-draggable: drag. The app header is that region, and
    it only exists once a workspace is open - this screen had none, measured in the
    running app as zero such elements. So the very first window a reader sees
    cannot be moved or double-click zoomed until they open a folder, and the same
    is true again whenever MDWN forgets a workspace whose folder went missing. */
describe("the first screen", () => {
  afterEach(cleanup)

  it("gives the window something to be dragged by", () => {
    const view = render(<EmptyWorkspace busy={false} error={null} onOpen={async () => {}} />)

    expect(view.container.querySelector(".drag-region")).not.toBeNull()
  })

  it("keeps its controls clickable rather than draggable", () => {
    const onOpen = vi.fn(async () => {})
    const view = render(<EmptyWorkspace busy={false} error={null} onOpen={onOpen} />)

    // window.css marks buttons inside a drag region as no-drag; the button must
    // therefore live inside one to stay clickable while the strip stays draggable.
    const region = view.container.querySelector(".drag-region")!
    expect(region.contains(screen.getByRole("button", { name: /open folder/i }))).toBe(false)
  })
})
