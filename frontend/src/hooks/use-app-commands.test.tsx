// @vitest-environment jsdom
import { renderHook } from "@testing-library/react"
import { describe, expect, it, vi } from "vitest"

vi.mock("../../wailsjs/runtime/runtime", () => ({ EventsOn: () => () => {} }))

const { useAppCommands } = await import("@/hooks/use-app-commands")
const { commandIsAvailable } = await import("@/hooks/use-app-commands")

const noModals = {
  creatingDocument: false,
  creatingFolder: false,
  renaming: null,
  moving: null,
  settingIcon: null,
  trashing: null,
  unsavedPrompt: null,
  choosingComparison: false,
  viewingSettings: false,
}

const handlers = (overrides = {}) => ({
  resolvingUnsaved: false,
  modals: noModals,
  onNewDocument: () => {},
  onNewFolder: () => {},
  onOpenFolder: () => {},
  onSave: () => {},
  onDuplicate: () => {},
  onCloseTab: () => {},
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

  it.each(["creatingDocument", "choosingComparison", "viewingSettings"] as const)(
    "is not, while %s",
    (source) => {
      expect(commandIsAvailable(handlers({ modals: { ...noModals, [source]: true } }))).toBe(false)
    },
  )

  it("is not, while a guarded action is settling", () => {
    expect(commandIsAvailable(handlers({ resolvingUnsaved: true }))).toBe(false)
  })

  it("is reported back, so the guide can say the same thing the guard does", () => {
    const open = renderHook(() => useAppCommands(handlers({ modals: { ...noModals, viewingSettings: true } })))
    const clear = renderHook(() => useAppCommands(handlers()))

    expect(open.result.current.available).toBe(false)
    expect(clear.result.current.available).toBe(true)
  })
})
