// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { FileTree } from "@/components/file-tree"
import type { WorkspaceEntry } from "@/types"

const file = (name: string): WorkspaceEntry =>
  ({ name, path: `/w/${name}`, relative: name, isDir: false, label: 0, identity: `${name}-id` }) as WorkspaceEntry
const folder = (name: string, children: WorkspaceEntry[]): WorkspaceEntry =>
  ({ ...file(name), isDir: true, children }) as WorkspaceEntry

const handlers = {
  favoritePaths: new Set<string>(),
  onToggleFavorite: () => {},
  onRename: () => {},
  onRenameTo: async () => {},
  onTrash: () => {},
  onMoveRequest: () => {},
  onMove: async () => {},
  onSetLabel: () => {},
  onSetIcon: async () => {},
  onResetIcon: () => {},
  trashSupported: true,
  trashDisplayName: "Trash",
}

function show(entries: WorkspaceEntry[]) {
  const onOpen = vi.fn(async () => {})
  render(<FileTree {...handlers} onOpen={onOpen} entries={entries} activePath={null} ariaLabel="Workspace documents" />)
  screen.getAllByRole("treeitem")[0].focus()
  return onOpen
}

const type = (...keys: string[]) => keys.map((key) => fireEvent.keyDown(document.activeElement!, { key }))
const focused = () => document.activeElement?.textContent?.normalize("NFC")

describe("typing on a row of the file tree", () => {
  beforeEach(() => { vi.useFakeTimers() })
  afterEach(() => {
    cleanup()
    pause() // what is typed is the window's, not one tree's
    vi.useRealTimers()
  })
  const pause = () => vi.advanceTimersByTime(2000)

  it("goes to the next row whose name starts with what is typed, whatever its case", () => {
    show([file("alpha.md"), file("Meeting.md"), file("Memo.md"), file("notes.md")])
    type("m", "e", "m")
    expect(focused()).toBe("Memo")
    expect(screen.getAllByRole("treeitem").filter((row) => row.tabIndex === 0)).toEqual([document.activeElement])
  })

  it("goes through the rows starting with one letter as it is pressed again, and around", () => {
    show([file("alpha.md"), file("beta.md"), file("beach.md")])
    type("b")
    expect(focused()).toBe("beta")
    type("b")
    expect(focused()).toBe("beach")
    pause()
    type("b")
    expect(focused()).toBe("beta")
  })

  it("starts over after a pause", () => {
    show([file("alpha.md"), file("beta.md"), file("eta.md")])
    type("b")
    pause()
    type("e")
    expect(focused()).toBe("eta")
  })

  it("takes a repeated character as the name's when a name has it", () => {
    show([file("2025.md"), file("2026.md"), file("22 March.md")])
    type("2", "2")
    expect(focused()).toBe("22 March")
  })

  it("stays put when no name starts that way, and does not match the extension", () => {
    show([file("alpha.md"), file("beta.md")])
    type("z")
    expect(focused()).toBe("alpha")
    pause()
    type(..."beta.m")
    expect(focused()).toBe("beta")
  })

  it("takes a space as part of a name being typed, and otherwise as opening the row", () => {
    const onOpen = show([file("alpha.md"), file("day one.md"), file("day two.md")])
    const [, , , space] = type("d", "a", "y", " ", "t")
    expect(space).toBe(false) // prevented, so the row is not pressed
    expect(focused()).toBe("day two")
    pause()
    expect(type(" ")).toEqual([true])
    expect(onOpen).not.toHaveBeenCalled()
  })

  it("reaches the rows of open folders and not those of closed ones", () => {
    show([folder("projects", [file("plan.md")]), file("alpha.md")])
    type("p", "l")
    expect(focused()).toBe("projects")
    fireEvent.click(document.activeElement!)
    pause()
    type("p", "l")
    expect(focused()).toBe("plan")
  })

  /** A row is not a text field, so no input method composes there: the keys
      arrive as the letters on them, not as syllables. */
  it.each([["NFC", "회의록"], ["NFD", "회의록".normalize("NFD")]])("finds a Hangul name stored as %s from the letters typed", (_, name) => {
    show([file("alpha.md"), file("하루.md"), file(`${name}.md`)])
    type("ㅎ", "ㅗ", "ㅣ", "ㅇ", "ㅡ", "ㅣ")
    expect(focused()).toBe("회의록")
  })

  it("finds a Hangul name from whole syllables too", () => {
    show([file("alpha.md"), file("하루.md"), file("회의록.md")])
    type("회", "의")
    expect(focused()).toBe("회의록")
  })

  it("leaves shortcuts, named keys and a composition alone", () => {
    show([file("alpha.md"), file("beta.md")])
    for (const init of [{ metaKey: true }, { ctrlKey: true }, { altKey: true }, { isComposing: true }]) {
      expect(fireEvent.keyDown(document.activeElement!, { key: "b", ...init })).toBe(true)
    }
    type("Process", "Backspace")
    expect(focused()).toBe("alpha")
  })

  it("does not carry letters typed on one tree's row into a rename field", () => {
    show([file("alpha.md"), file("beta.md")])
    fireEvent.keyDown(document.activeElement!, { key: "F2" })
    const field = screen.getByRole("textbox")
    fireEvent.keyDown(field, { key: "b" })
    expect(document.activeElement).toBe(field)
  })
})

describe("F2 on a row of the file tree", () => {
  afterEach(cleanup)

  it.each([["a document", file("alpha.md"), "alpha.md"], ["a folder", folder("projects", []), "projects"]])("renames %s in place", (_, entry, name) => {
    show([entry as WorkspaceEntry])
    fireEvent.keyDown(document.activeElement!, { key: "F2" })
    expect(document.activeElement).toBe(screen.getByRole("textbox", { name: `Rename ${name}` }))
    fireEvent.keyDown(document.activeElement!, { key: "Escape" })
    expect(document.activeElement).toBe(screen.getByRole("treeitem"))
  })

  it("is left alone with a modifier held", () => {
    show([file("alpha.md")])
    fireEvent.keyDown(document.activeElement!, { key: "F2", shiftKey: true })
    expect(screen.queryByRole("textbox")).toBeNull()
  })
})
