// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

import { SettingsPanel, settingsWidthRange } from "@/components/settings-panel"
import { toggleVariants } from "@/components/ui/toggle"

const stubPane = { width: 288, beginResize: () => {}, adjust: () => {} }

function show(overrides: Partial<Parameters<typeof SettingsPanel>[0]> = {}) {
  const props = {
    focusNonce: 1,
    onClose: () => {},
    themeMode: "system" as const,
    onThemeMode: () => {},
    comfort: "normal" as const,
    onComfort: () => {},
    editorMode: "source" as const,
    onEditorMode: () => {},
    pane: stubPane,
    drawnWidth: 288,
    widthMaximum: 420,
    ...overrides,
  }
  return render(<SettingsPanel {...props} />)
}

afterEach(() => {
  cleanup()
  localStorage.clear()
})

/** Beside the document rather than over it. Every setting here changes how text
    looks, and a dialog covers the one thing the reader is judging the change by. */
describe("the settings panel", () => {
  it("offers each remembered choice as a named group", () => {
    show()

    for (const name of ["Theme", "Contrast", "Documents open in"]) {
      expect(screen.getByRole("radiogroup", { name })).toBeTruthy()
    }
  })

  /** Measured in the running app after the options were stacked: the group said
      it was vertical but Down did nothing and Right moved the focus, because the
      orientation was mirrored onto an attribute and never handed to the control
      that owns the arrow keys. A reader looking at a column presses Down. */
  it("says which way its options run", () => {
    show()

    for (const name of ["Theme", "Contrast", "Documents open in"]) {
      expect(screen.getByRole("radiogroup", { name }).getAttribute("aria-orientation")).toBe("vertical")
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
      which is the largest single thing a reader can do for comfort. */
  it("says what following the system is for", () => {
    show()

    expect(screen.getByText(/brightness of the room/i)).toBeTruthy()
  })

  it("points at the menu bar rather than repeating it", () => {
    show()

    expect(screen.getByText(/on the menu bar, beside the shortcut that runs/)).toBeTruthy()
    expect(screen.queryByText("Toggle sidebar")).toBeNull()
  })

  /** It used to say every shortcut MDWN answers is on the menu bar. Find is not,
      and unlike the other absentee it has no menu item at all: Delete on a
      focused tab is a second key for Close Tab, which is on File with its own
      Cmd+W, while find is nowhere. Measured in the running app - Cmd+F opens a
      panel with Find, Replace and the case, regexp and whole-word toggles, and
      the menu bar holds the application menu, File, View, Edit and Window with
      no Find in any of them. A reader who took the sentence at its word and
      looked there for search would conclude MDWN has none.

      So the sentence now claims what is true of commands, and names the one
      thing the menus cannot speak for. */
  it("does not claim the menu bar holds every shortcut, and names the one it does not", () => {
    show()

    expect(screen.queryByText(/Every shortcut/)).toBeNull()
    expect(screen.getByText(/find and replace/i)).toBeTruthy()
  })

  // Said once, here, rather than only when a reader runs into it.
  it("says what MDWN will not do", () => {
    show()

    expect(screen.getByText(/Symbolic links are neither shown nor followed/)).toBeTruthy()
    expect(screen.getByText(/larger than 64 MB/)).toBeTruthy()
    // The one thing the scan leaves alone that this list did not mention.
    // Measured in the app: a workspace holding .hidden-note.md, .config/ and a
    // .git of 3,000 files listed one document and the footer said "· 1 document"
    // - nothing shown, nothing counted, and no explanation anywhere. Symlinks,
    // pipes and unreadable folders are all counted in that footer; a dot is the
    // only rule with no trace of itself.
    expect(screen.getByText(/begins with a dot/)).toBeTruthy()
    // The section says it is here so a reader is told "rather than only when a
    // reader runs into it", and the refusal threshold on its own reads as though
    // anything under it is comfortable. Measured in the app with a probe that
    // survives a frozen main thread: 2 MiB blocks 284ms while typing, 8 MiB
    // 1.1s, 20 MiB 3.1s, and 59.5 MiB - inside the documented limit - 8.2s.
    expect(screen.getByText(/pauses for about three seconds/)).toBeTruthy()
  })

  it("names itself as a region of the window", () => {
    show()

    expect(screen.getByRole("complementary", { name: "Settings" })).toBeTruthy()
  })

  /** Not a dialog, so nothing dismisses it for the reader. Both ways out are the
      ones a Mac reader already reaches for. */
  it("closes on its button", () => {
    const onClose = vi.fn()
    show({ onClose })

    fireEvent.click(screen.getByRole("button", { name: /close settings/i }))

    expect(onClose).toHaveBeenCalled()
  })

  it("closes on Escape from inside it", () => {
    const onClose = vi.fn()
    show({ onClose })

    fireEvent.keyDown(screen.getByRole("complementary", { name: "Settings" }), { key: "Escape" })

    expect(onClose).toHaveBeenCalled()
  })

  /** Opened from the menu bar, so the reader's focus is wherever they left it -
      in the document, most likely. Without this the only way in is to tab past
      the whole tree. */
  it("takes the focus when it opens", () => {
    show()

    expect(document.activeElement).toBe(screen.getByRole("complementary", { name: "Settings" }))
  })

  it("gives the focus back to whatever had it when it closes", () => {
    const outside = document.createElement("button")
    document.body.append(outside)
    outside.focus()

    const view = show()
    expect(document.activeElement).not.toBe(outside)
    view.unmount()

    expect(document.activeElement).toBe(outside)
    outside.remove()
  })

  /** Settings is on the menu bar, so a reader whose focus has wandered back to
      the document reaches for Cmd-comma again - which on a Mac brings the
      settings window forward. Measured in the running app: with the panel
      already open it did nothing at all, leaving the only way back in a tab
      past the whole tree and the document. */
  it("takes the focus again when it is asked for a second time", () => {
    const view = show({ focusNonce: 1 })
    const panel = screen.getByRole("complementary", { name: "Settings" })
    screen.getAllByRole("radio")[0].blur()
    ;(document.activeElement as HTMLElement | null)?.blur()
    expect(document.activeElement).not.toBe(panel)

    view.rerender(<SettingsPanel
      focusNonce={2} onClose={() => {}}
      themeMode="system" onThemeMode={() => {}}
      comfort="normal" onComfort={() => {}}
      editorMode="source" onEditorMode={() => {}}
      pane={stubPane} drawnWidth={288} widthMaximum={420}
    />)

    expect(document.activeElement).toBe(panel)
  })

  it("carries its own remembered width, not the sidebar's", () => {
    localStorage.setItem("mdwn.sidebar-width", "400")
    show()

    expect(screen.getByRole("complementary", { name: "Settings" }).style.width).not.toBe("400px")
  })

  /** Measured in the running app: at the smallest window MDWN allows and a
      sidebar dragged to its widest, the two panes wanted 840px of 760 and the
      panel ran off the edge - its close button with it, leaving a reader with a
      mouse no way out of a panel they could only half see. It yields instead,
      down to a floor it can still be read at: the widest the sidebar can get
      leaves 340, and the floor is under that. */
  it("gives way rather than running off the edge of a narrow window", () => {
    show()
    const panel = screen.getByRole("complementary", { name: "Settings" })

    expect(panel.className).not.toContain("shrink-0")
    expect(panel.className).toContain("min-w-[232px]")
  })

  /** The shared toggle paints its chosen item with --muted, which was chosen
      against the document background. On the panel's sidebar surface the two
      are five units apart: measured in the running app, the chosen option was
      invisible. It is marked the way this app marks the row you are on
      everywhere else - the sidebar accent and a spine down its leading edge. */
  it("marks the chosen option the way the tree marks the open document", () => {
    show({ themeMode: "dark" })
    const dark = screen.getAllByRole("radio").find((r) => r.textContent === "Dark")!

    expect(dark.hasAttribute("data-pressed")).toBe(true)
    expect(dark.className).toContain("data-pressed:bg-sidebar-accent")
    expect(dark.className).toContain("var(--spine)")
    expect(toggleVariants()).toContain("data-pressed:bg-muted")
  })

  /** The hint said "The footer switches the document in front of you; this is
      where the next one starts", which reads as two separate things: a
      momentary switch and a default sitting behind it. Measured in the running
      app, both ways: pressing the footer's toggle flips this choice and writes
      it to storage, and picking a choice here switches the document already
      open. There is one setting, and the sentence promised two.

      Asserted against the whole panel rather than the hint's own element,
      because "the footer" appears again further down about skipped symbolic
      links and a text query for it matches both. */
  it("does not promise the footer is a separate thing from this choice", () => {
    show()

    const panel = screen.getByRole("complementary", { name: "Settings" }).textContent ?? ""
    expect(panel).not.toContain("the next one starts")
    expect(panel).toMatch(/same choice/i)
  })
})

/** The panel is drawn narrower than its remembered width when there is not room
    for both it and the sidebar and the document - see lib/fit-panes. What the
    separator announces has to be what the panel actually is: the sidebar's own
    test puts it plainly, "the value a screen reader announces has to be the range
    the width is really clamped to, so both come from one place", and this one
    announced the remembered number while being drawn at another. Measured in the
    running app at 760 wide: the sidebar's separator said 208, which is what it
    was, and this one said 300, which it was not. */
describe("the settings separator when there is not room for the whole panel", () => {
  it("announces the width the panel is drawn at", () => {
    render(
      <SettingsPanel
        focusNonce={1} onClose={() => {}} themeMode="system" onThemeMode={() => {}}
        comfort="normal" onComfort={() => {}} editorMode="source" onEditorMode={() => {}}
        pane={{ width: 300, beginResize: () => {}, adjust: () => {} }} drawnWidth={232} widthMaximum={420}
      />,
    )

    const separator = screen.getByRole("separator", { name: /settings/i })

    expect(separator.getAttribute("aria-valuenow")).toBe("232")
  })

  it("still announces the range the reader may set", () => {
    render(
      <SettingsPanel
        focusNonce={1} onClose={() => {}} themeMode="system" onThemeMode={() => {}}
        comfort="normal" onComfort={() => {}} editorMode="source" onEditorMode={() => {}}
        pane={{ width: 300, beginResize: () => {}, adjust: () => {} }} drawnWidth={232} widthMaximum={420}
      />,
    )

    const separator = screen.getByRole("separator", { name: /settings/i })

    expect(separator.getAttribute("aria-valuemin")).toBe(String(settingsWidthRange.minimum))
    expect(separator.getAttribute("aria-valuemax")).toBe(String(settingsWidthRange.maximum))
  })
})
