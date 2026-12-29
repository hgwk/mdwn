// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { MoveEntryDialog } from "@/components/move-entry-dialog"
import { RenameEntryDialog } from "@/components/rename-entry-dialog"
import { TrashEntryDialog } from "@/components/trash-entry-dialog"
import { UnsavedChangesDialog } from "@/components/unsaved-changes-dialog"
import type { WorkspaceEntry, WorkspaceSnapshot } from "@/types"

const folder = { name: "drafts", path: "/w/drafts", relative: "drafts", isDir: true, label: 0, identity: "d", children: [] } as unknown as WorkspaceEntry
const other = { ...folder, name: "old", path: "/w/old", relative: "old", identity: "o" } as WorkspaceEntry
const snapshot = { path: "/w", name: "w", identity: "w", tree: [folder, other] } as unknown as WorkspaceSnapshot
const nothing = async () => {}

/** Base UI keeps a closing dialog up until its animations end, which jsdom has none of. */
let finish = () => {}
beforeEach(() => {
  const finished = new Promise<void>((resolve) => { finish = resolve })
  Element.prototype.getAnimations = vi.fn(() => [{ finished, pending: false, playState: "running" } as unknown as Animation])
})
afterEach(() => {
  finish()
  cleanup()
  Reflect.deleteProperty(Element.prototype, "getAnimations")
})

describe("a dialog that is closing", () => {
  const dialogs: [string, (open: boolean) => React.ReactElement][] = [
    ["unsaved changes", (open) => <UnsavedChangesDialog action={open ? { title: "Save changes before quitting?", description: "Unsaved changes will be discarded.", documentNames: ["a.md"] } : null} resolving={false} onResolve={() => {}} />],
    ["rename", (open) => <RenameEntryDialog entry={open ? folder : null} onOpenChange={() => {}} onRename={nothing} />],
    ["move", (open) => <MoveEntryDialog entry={open ? folder : null} snapshot={snapshot} onOpenChange={() => {}} onMove={nothing} />],
    ["trash", (open) => <TrashEntryDialog target={open ? { entry: folder, identity: "d" } : null} onOpenChange={() => {}} onTrash={nothing} displayName="Trash" recoverable />],
  ]
  it.each(dialogs)("goes on saying what it asked: %s", (_name, dialog) => {
    const view = render(dialog(true))
    const popup = () => screen.getByRole(/alert/.test(view.baseElement.querySelector("[role$=dialog]")!.getAttribute("role")!) ? "alertdialog" : "dialog", { hidden: true })
    const said = popup().textContent
    const typed = popup().querySelector<HTMLInputElement>("input, select")?.value

    view.rerender(dialog(false))

    expect(popup().hasAttribute("data-closed")).toBe(true)
    expect(popup().textContent).toBe(said)
    expect(popup().querySelector<HTMLInputElement>("input, select")?.value).toBe(typed)
  })
})
