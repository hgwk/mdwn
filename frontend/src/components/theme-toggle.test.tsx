// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

import { ThemeToggle } from "@/components/theme-toggle"

/** The icon says which mode you are in and the label says what a click will do,
    so the two never say the same thing - and a reader who cannot see the icon
    gets only the label. This is the app's one theme control, so its accessible
    name has to carry both: where you are and where the click goes. */
describe("the theme toggle", () => {
  afterEach(cleanup)

  it.each([
    ["system" as const, /following the system/i, /switch to the light theme/i],
    ["light" as const, /light theme/i, /switch to the dark theme/i],
    ["dark" as const, /dark theme/i, /follow the system theme/i],
  ])("names the current mode and the next step in %s", (mode, current, next) => {
    render(<ThemeToggle mode={mode} onCycle={() => {}} />)

    const name = screen.getByRole("button").getAttribute("aria-label") ?? ""
    expect(name).toMatch(current)
    expect(name).toMatch(next)
  })

  it("still cycles when clicked", () => {
    const onCycle = vi.fn()
    render(<ThemeToggle mode="system" onCycle={onCycle} />)

    screen.getByRole("button").click()

    expect(onCycle).toHaveBeenCalledTimes(1)
  })
})
