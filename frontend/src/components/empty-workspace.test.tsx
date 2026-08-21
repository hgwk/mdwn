// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

import { EmptyWorkspace } from "@/components/empty-workspace"

describe("EmptyWorkspace", () => {
  afterEach(cleanup)

  it("gives the frameless first window a drag region", () => {
    const view = render(<EmptyWorkspace busy={false} error={null} onOpen={async () => {}} />)
    expect(view.container.querySelector(".drag-region")).not.toBeNull()
  })

  it("keeps the Open folder control outside the drag region", () => {
    const view = render(<EmptyWorkspace busy={false} error={null} onOpen={async () => {}} />)
    const region = view.container.querySelector(".drag-region")!
    expect(region.contains(screen.getByRole("button", { name: /open folder/i }))).toBe(false)
  })

  it("announces a long startup error and can retry the retained folder", () => {
    const onRetryRecent = vi.fn(async () => {})
    render(
      <EmptyWorkspace
        busy={false}
        error={'workspace folder is unavailable: "a very long removable workspace name"'}
        recentName="notes"
        onOpen={async () => {}}
        onRetryRecent={onRetryRecent}
      />,
    )

    const alert = screen.getByRole("alert")
    expect(alert.textContent).toMatch(/unavailable/i)
    expect(alert.querySelector("[class*='overflow-wrap:anywhere']")).toBeTruthy()
    fireEvent.click(screen.getByRole("button", { name: /retry notes/i }))
    expect(onRetryRecent).toHaveBeenCalledOnce()
  })
})
