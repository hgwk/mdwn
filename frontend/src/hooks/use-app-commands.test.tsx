// @vitest-environment jsdom
import { renderHook } from "@testing-library/react"
import { describe, expect, it, vi } from "vitest"

vi.mock("../../wailsjs/runtime/runtime", () => ({ EventsOn: () => () => {} }))

const { useAppCommands } = await import("@/hooks/use-app-commands")
const { commandIsAvailable } = await import("@/hooks/use-app-commands")
const { commands } = await import("@/hooks/use-app-commands")
const { shortcuts } = await import("@/lib/shortcuts")

const noModals = {
  creatingDocument: false,
  creatingFolder: false,
  renaming: null,
  moving: null,
  settingIcon: null,
  trashing: null,
  unsavedPrompt: null,
  choosingComparison: false,
  quickOpen: false,
  goingToHeading: false,
  searching: false,
}

const handlers = (overrides = {}) => ({
  resolvingUnsaved: false,
  modals: noModals,
  onNewDocument: () => {},
  onNewFolder: () => {},
  onOpenFolder: () => {},
  onQuickOpen: () => {},
  onSearch: () => {},
  onGoToHeading: () => {},
  onSave: () => {},
  onDuplicate: () => {},
  onCloseTab: () => {},
  onNextTab: () => {},
  onBack: () => {},
  onCommandPalette: () => {},
  onForward: () => {},
  onPreviousTab: () => {},
  onToggleSidebar: () => {},
  onToggleSource: () => {},
  onOpenSettings: () => {},
  ...overrides,
})

/** The guard and the guide have to agree. Holding the modifier with a dialog open
    raised a list of nine shortcuts that the guard would refuse - and the reader
    most likely holding it there is reaching for Cmd+W to dismiss the dialog, which
    is the case the guard exists for. One answer to "can a command run right now",
    asked by whoever needs it. */
describe("whether the window is taking commands", () => {
  it("is, with nothing in front of the reader", () => {
    expect(commandIsAvailable(handlers())).toBe(true)
  })

  it.each(["creatingDocument", "choosingComparison", "quickOpen", "goingToHeading", "searching"] as const)(
    "is not, while %s",
    (source) => {
      expect(commandIsAvailable(handlers({ modals: { ...noModals, [source]: true } }))).toBe(false)
    },
  )

  it("is not, while a guarded action is settling", () => {
    expect(commandIsAvailable(handlers({ resolvingUnsaved: true }))).toBe(false)
  })

  it("is reported back, so the guide can say the same thing the guard does", () => {
    const open = renderHook(() => useAppCommands(handlers({ modals: { ...noModals, creatingFolder: true } })))
    const clear = renderHook(() => useAppCommands(handlers()))

    expect(open.result.current.available).toBe(false)
    expect(clear.result.current.available).toBe(true)
  })
})

/** The manifest is one file read by three things: this dispatcher, the guide,
    and the native menu Go builds from the same bytes. Go refuses a manifest it
    could not honour - an incomplete row, a repeated command, two commands on one
    chord - but it cannot see across the bridge, and the mistake it cannot see is
    the quietest one: add a tenth command and it gets a menu row and an
    accelerator, and lands on a dispatcher that has no handler for it. The
    lookup is optional-called, so pressing it does nothing at all and says
    nothing. Both directions, because a handler nobody can reach is dead weight
    that reads as a working feature. */
describe("the manifest and the handlers behind it", () => {
  const dispatched = Object.keys(commands(handlers()))
  const listed = shortcuts.map((shortcut) => shortcut.command)

  it("has a handler for every command the manifest offers", () => {
    expect(listed.filter((command) => !dispatched.includes(command))).toEqual([])
  })

  it("offers every handler it carries", () => {
    expect(dispatched.filter((command) => !listed.includes(command))).toEqual([])
  })
})
