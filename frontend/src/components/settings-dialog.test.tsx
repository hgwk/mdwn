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
/** Measured in the running app: an arrow key moves the focus across a settings
    row but leaves the selection where it was, because underneath it is a toggle
    group and that is toolbar behaviour. A radiogroup promises the opposite, and
    a reader who cannot see the outline hears "Light, not checked" while the
    theme stays dark. The choice follows the focus instead. */
it("moves the choice wherever the focus goes", () => {
  const spy = vi.fn()
  show({ themeMode: "dark", onThemeMode: spy })
  const radios = screen.getAllByRole("radio")
  radios.find((r) => r.textContent === "Dark")!.focus()

  radios.find((r) => r.textContent === "Light")!.focus()

  expect(spy).toHaveBeenCalledWith("light")
})

/** Following the focus only counts once the reader is inside the row. The
    dialog puts the focus on the first option when it opens, so without this a
    reader on a dark theme would have it silently set back to the system the
    moment they opened the page to look at it - measured in the running app
    before this guard existed. */
it("leaves the choice alone when the focus arrives from outside", () => {
  const spy = vi.fn()
  show({ themeMode: "dark", onThemeMode: spy })

  screen.getAllByRole("radio").find((r) => r.textContent === "Follow the system")!.focus()

  expect(spy).not.toHaveBeenCalled()
})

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
