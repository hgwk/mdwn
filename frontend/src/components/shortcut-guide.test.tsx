// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it } from "vitest"

import { ShortcutGuide } from "@/components/shortcut-guide"

describe("the shortcut guide", () => {
  afterEach(cleanup)

  it("lists the editor's formatting keys beside the window's commands", () => {
    render(<ShortcutGuide visible />)
    const guide = screen.getByRole("complementary", { name: "Keyboard shortcuts" })

    expect(guide.textContent).toContain("Quick open")
    expect(guide.textContent).toContain("In the editor")
    for (const label of ["Bold", "Italic", "Link", "Task", "Go to heading"]) expect(guide.textContent).toContain(label)
  })

  it("draws nothing while hidden", () => {
    render(<ShortcutGuide visible={false} />)
    expect(screen.queryByRole("complementary")).toBeNull()
  })
})
