// @vitest-environment jsdom
import { renderHook } from "@testing-library/react"
import { describe, expect, it, vi } from "vitest"

const SetAvailableCommands = vi.fn(async (_commands: string[]) => {})
vi.mock("../../wailsjs/runtime/runtime", () => ({ EventsOn: () => () => {} }))
vi.mock("../../wailsjs/go/main/App", () => ({ SetAvailableCommands }))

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
  openRecent: false,
  sendingReference: false,
  pastVersions: false,
}

const handlers = (overrides = {}) => ({
  resolvingUnsaved: false,
  workspaceOpen: true,
  openTabs: 2,
  documentOpen: true,
  outsideChangeCount: 1,
  modals: noModals,
  onNewDocument: () => {},
  onNewFolder: () => {},
  onOpenFolder: () => {},
  onOpenRecent: () => {},
  onQuickOpen: () => {},
  onSearch: () => {},
  onGoToHeading: () => {},
  onFind: () => {},
  onSave: () => {},
  onDuplicate: () => {},
  onCopyReference: () => {},
  onNextChangedDocument: () => {},
  onSendReference: () => {},
  onPrint: () => {},
  onPastVersions: () => {},
  onNextChange: () => {},
  onPreviousChange: () => {},
  onPutBackChange: () => {},
  onKeepChange: () => {},
  onCompareChanges: () => {},
  onClearChanges: () => {},
  onCloseTab: () => {},
  onReopenTab: () => {},
  onNextTab: () => {},
  onBack: () => {},
  onCommandPalette: () => {},
  onForward: () => {},
  onPreviousTab: () => {},
  onToggleSidebar: () => {},
  onToggleOutline: () => {},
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

  /** On the first screen Cmd+P raised a switcher nothing drew, and with it
      "up" every later command stood down, Cmd+O included. */
  it("runs only what needs no folder while none is open", () => {
    const ran: string[] = []
    const { result } = renderHook(() => useAppCommands(handlers({
      workspaceOpen: false,
      onQuickOpen: () => ran.push("quick-open"), onNewDocument: () => ran.push("new-document"),
      onOpenFolder: () => ran.push("open-folder"), onOpenRecent: () => ran.push("open-recent"),
    })))
    for (const command of ["quick-open", "new-document", "open-folder", "open-recent"]) result.current.run(command)
    expect(ran).toEqual(["open-folder", "open-recent"])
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

/** The native menu dims what the window would refuse, from this list. */
describe("what the menus are told", () => {
  const told = (overrides = {}) => {
    SetAvailableCommands.mockClear()
    renderHook(() => useAppCommands(handlers(overrides)))
    return SetAvailableCommands.mock.calls.at(-1)![0]
  }

  it("names every command with documents open", () => {
    expect(told()).toEqual(shortcuts.map((shortcut) => shortcut.command))
  })

  it("leaves out what needs a folder on the first screen", () => {
    expect(told({ workspaceOpen: false, documentOpen: false, openTabs: 0 }))
      .toEqual(["open-folder", "open-recent", "zoom-in", "zoom-out", "zoom-reset", "new-version", "open-settings"])
  })

  it("leaves out what needs a document while none is open", () => {
    const names = told({ documentOpen: false, openTabs: 0 })
    for (const command of ["save", "duplicate-document", "close-tab", "find", "go-to-heading", "next-tab", "previous-tab"])
      expect(names).not.toContain(command)
    for (const command of ["new-document", "quick-open", "search-workspace", "reopen-closed-tab"])
      expect(names).toContain(command)
  })

  it("leaves out moving between tabs with one open", () => {
    const names = told({ openTabs: 1 })
    expect(names).not.toContain("next-tab")
    expect(names).toContain("close-tab")
  })

  it("leaves out going through outside changes while there are none", () => {
    const names = told({ outsideChangeCount: 0 })
    for (const command of ["next-change", "previous-change", "put-back-change", "keep-change", "compare-changes", "clear-changes"])
      expect(names).not.toContain(command)
  })

  it("names nothing while a dialog is up", () => {
    expect(told({ modals: { ...noModals, creatingDocument: true } })).toEqual([])
  })

  it("says it again only when it changes", () => {
    SetAvailableCommands.mockClear()
    const { rerender } = renderHook(({ openTabs }) => useAppCommands(handlers({ openTabs })), { initialProps: { openTabs: 2 } })
    rerender({ openTabs: 3 })
    expect(SetAvailableCommands).toHaveBeenCalledTimes(1)
    rerender({ openTabs: 1 })
    expect(SetAvailableCommands).toHaveBeenCalledTimes(2)
  })
})

describe("a command with nothing to act on", () => {
  it("is dimmed in the menus and still harmless to press", () => {
    SetAvailableCommands.mockClear()
    const onBack = vi.fn()
    const { result } = renderHook(() => useAppCommands(handlers({ nothingFor: ["go-back"], onBack })))
    expect(SetAvailableCommands.mock.lastCall?.[0]).not.toContain("go-back")
    expect(SetAvailableCommands.mock.lastCall?.[0]).toContain("go-forward")
    // The menu can be a moment behind two quick presses; the key must not be.
    result.current.run("go-back")
    expect(onBack).toHaveBeenCalledOnce()
  })
})
