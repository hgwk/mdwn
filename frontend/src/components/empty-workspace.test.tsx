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

/** Seen on the running app's first screen with a remembered folder that had gone
    away: the buttons and the shortcut hint sit in one row, and the hint is the
    last child, so a Retry button appearing between them left "⌘O" reading as
    Retry's shortcut. It is not - ⌘O is open-folder, which opens the picker
    rather than retrying the folder that failed - and nothing but position said
    which control it belonged to. */
describe("the shortcut hint on the first screen", () => {
  const shown = (extra: Partial<Parameters<typeof EmptyWorkspace>[0]> = {}) =>
    render(<EmptyWorkspace busy={false} error={null} onOpen={async () => {}} {...extra} />)

  const hint = (view: ReturnType<typeof render>) =>
    [...view.container.querySelectorAll("span")].find((s) => /⌘O|Ctrl\+O/.test(s.textContent ?? ""))!

  it("stays beside Open folder when a retry sits in the same row", () => {
    const view = shown({ recentName: "notes", onRetryRecent: async () => {} })

    const open = [...view.container.querySelectorAll("button")].find((b) => /Open folder/.test(b.textContent ?? ""))!
    expect(hint(view).previousElementSibling).toBe(open)
  })

  it("says which control it belongs to rather than leaving it to position", () => {
    const view = shown({ recentName: "notes", onRetryRecent: async () => {} })

    const open = [...view.container.querySelectorAll("button")].find((b) => /Open folder/.test(b.textContent ?? ""))!
    expect(open.getAttribute("aria-describedby")).toBe(hint(view).id)
    expect(hint(view).id).toBeTruthy()
  })

  it("is still beside Open folder when there is nothing to retry", () => {
    const view = shown()

    const open = [...view.container.querySelectorAll("button")].find((b) => /Open folder/.test(b.textContent ?? ""))!
    expect(hint(view).previousElementSibling).toBe(open)
  })
})

describe("the recent folders on the first screen", () => {
  afterEach(cleanup)

  it("open when pressed, newest first and five at most", () => {
    const onOpenRecent = vi.fn(async () => {})
    render(<EmptyWorkspace busy={false} error={null} onOpen={async () => {}} onOpenRecent={onOpenRecent}
      recentFolders={["/w/one", "/w/two", "/w/3", "/w/4", "/w/5", "/w/6"]} />)
    expect(screen.getByRole("heading", { name: "Recent" })).toBeTruthy()
    expect(screen.getAllByRole("listitem")).toHaveLength(5)
    fireEvent.click(screen.getByRole("button", { name: "two" }))
    expect(onOpenRecent).toHaveBeenCalledWith("/w/two")
  })

  it("are not mentioned when there are none", () => {
    render(<EmptyWorkspace busy={false} error={null} onOpen={async () => {}} onOpenRecent={async () => {}} />)
    expect(screen.queryByRole("list")).toBeNull()
    expect(screen.queryByRole("heading", { name: "Recent" })).toBeNull()
  })
})
