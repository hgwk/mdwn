// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

import { SettingsDialog } from "@/components/settings-dialog"
import { toggleVariants } from "@/components/ui/toggle"

function show(overrides: Partial<Parameters<typeof SettingsDialog>[0]> = {}) {
  const props = {
    open: true,
    onOpenChange: () => {},
    themeMode: "system" as const,
    onThemeMode: () => {},
    comfort: "normal" as const,
    onComfort: () => {},
    editorMode: "source" as const,
    onEditorMode: () => {},
    ...overrides,
  }
  return render(<SettingsDialog {...props} />)
}

afterEach(cleanup)

/** Nothing here was hidden before - theme and view both have a footer toggle.
    Contrast is what needed a page: a fourth and fifth state cannot go on a
    control the reader cycles through, because finding one means passing the
    others. */
describe("the settings page", () => {
  it("offers each remembered choice as a named group", () => {
    show()

    for (const name of ["Theme", "Contrast", "Documents open in"]) {
      expect(screen.getByRole("radiogroup", { name })).toBeTruthy()
    }
  })

  it("shows which one is on", () => {
    show({ themeMode: "dark", comfort: "soft", editorMode: "formatted" })

    for (const name of [/^Dark/, /^Softer/, /^Formatted preview/]) {
      expect(screen.getByRole("radio", { name, checked: true })).toBeTruthy()
    }
  })

  it.each([
    ["Theme", /^Light$/, "onThemeMode", "light"],
    ["Contrast", /^Softer/, "onComfort", "soft"],
    ["Documents open in", /^Formatted preview$/, "onEditorMode", "formatted"],
  ])("hands back the %s the reader chose", (_group, label, handler, value) => {
    const spy = vi.fn()
    show({ [handler]: spy })

    fireEvent.click(screen.getByRole("radio", { name: label }))

    expect(spy).toHaveBeenCalledWith(value)
  })

  /** Following the system keeps the window near the brightness of the room,
      which is the largest single thing a reader can do for comfort - so the page
      says why rather than listing three words. */
  it("says what following the system is for", () => {
    show()

    expect(screen.getByText(/brightness of the room/i)).toBeTruthy()
  })

  /** The shortcut list lived here for a moment and made the page mostly not
      settings - 264px of reference against 300px of choices, which is what forced
      it to scroll. Every shortcut is on the menu bar now, beside the command it
      runs, which is where a Mac reader looks and cannot drift from what the app
      answers. The page says so rather than repeating it. */
  it("points at the menu bar rather than repeating it", () => {
    show()

    expect(screen.getByText(/Every shortcut it answers is on the menu bar/)).toBeTruthy()
    expect(screen.queryByText("Toggle sidebar")).toBeNull()
  })

  // Said once, here, rather than only when a reader runs into it.
  it("says what MDWN will not do", () => {
    show()

    expect(screen.getByText(/Symbolic links are neither shown nor followed/)).toBeTruthy()
    expect(screen.getByText(/larger than 64 MB/)).toBeTruthy()
  })
})

/** The rows are a toggle group wearing radio semantics, and the group brings its
    own aria-pressed along. A radio is checked or not; pressed is what a
    formatting toolbar's buttons are, and an element claiming both leaves a
    reader who cannot see the outline to reconcile two answers to one question. */
it("still shows the chosen one once pressed is gone", () => {
  show({ themeMode: "dark" })
  const dark = screen.getAllByRole("radio").find((r) => r.textContent === "Dark")!

  // The attribute Base UI marks the chosen item with, and the rule that paints it.
  expect(dark.hasAttribute("data-pressed")).toBe(true)
  expect(toggleVariants()).toContain("data-pressed:bg-muted")
})

it("says checked without also saying pressed", () => {
  show({ themeMode: "dark", comfort: "soft", editorMode: "formatted" })

  for (const radio of screen.getAllByRole("radio")) {
    expect(radio.getAttribute("aria-checked")).toBeTruthy()
    expect(radio.hasAttribute("aria-pressed")).toBe(false)
  }
})
