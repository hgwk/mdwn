// @vitest-environment jsdom
import { act, cleanup, render, renderHook, screen } from "@testing-library/react"
import { afterEach, expect, it, vi } from "vitest"

import { ManyChangedDocuments } from "@/components/changed-mark"
import { FileTree } from "@/components/file-tree"
import { TabBar } from "@/components/tab-bar"
import { useChangedDocumentMarks } from "@/hooks/use-changed-documents"
import { clearChangedDocuments, MARKED_ROWS_LIMIT } from "@/lib/changed-documents"
import { patchWorkspaceEntryIdentity } from "@/lib/workspace-snapshot"
import type { DocumentSession, WorkspaceEntry, WorkspaceSnapshot } from "@/types"

const file = (path: string, outside?: string, identity = path) =>
  ({ path, name: path.split("/").pop(), relative: path.slice(3), isDir: false, label: 0, identity, outside }) as WorkspaceEntry
const folder = (path: string, children: WorkspaceEntry[]) => ({ ...file(path), isDir: true, children }) as WorkspaceEntry

afterEach(cleanup)

function open(tree: WorkspaceEntry[], front: string | null = null) {
  const openDocument = vi.fn(async (path: string) => { activePath = path })
  let activePath = front
  const hook = renderHook((props: { activePath: string | null; tree: WorkspaceEntry[] }) =>
    useChangedDocumentMarks({ activePath: props.activePath, snapshot: { tree: props.tree }, openDocument }), { initialProps: { activePath, tree } })
  const show = (next: string | null, listed = tree) => {
    tree = listed
    hook.rerender({ activePath: next, tree })
  }
  return { hook, openDocument, show, front: () => activePath }
}

function Rows({ tree, tabs = [], active = null }: { tree: WorkspaceEntry[]; tabs?: Partial<DocumentSession>[]; active?: string | null }) {
  const nothing = () => {}
  const later = async () => {}
  return <>
    <ManyChangedDocuments />
    <FileTree entries={tree} activePath={null} favoritePaths={new Set()} onOpen={later} onToggleFavorite={nothing} onRename={nothing} onRenameTo={later} onTrash={nothing} onMoveRequest={nothing} onMove={later} onSetLabel={nothing} onSetIcon={later} onResetIcon={nothing} trashSupported trashDisplayName="Trash" />
    <TabBar documents={tabs as DocumentSession[]} activePath={active} onActivate={nothing} onClose={nothing} onMove={nothing} />
  </>
}
const row = (name: RegExp) => screen.getByRole("treeitem", { name })

it("marks a changed document's row, the closed folder over one, and its tab, in words as well", async () => {
  const tree = [folder("/w/notes", [folder("/w/notes/deep", [file("/w/notes/deep/a.md", "1")])]), file("/w/b.md", "2"), file("/w/c.md")]
  render(<Rows tree={tree} tabs={[{ path: "/w/b.md", name: "b.md" }, { path: "/w/c.md", name: "c.md" }]} active="/w/c.md" />)
  act(() => { open(tree) })

  expect(row(/^b/).textContent).toBe("b, changed outside MDWN")
  expect(row(/^c/).textContent).toBe("c")
  expect(row(/^notes/).textContent).toBe("notes, holds documents changed outside MDWN")
  expect(screen.getByRole("tab", { name: "b, changed outside MDWN" })).toBeTruthy()

  act(() => row(/^notes/).click())
  expect(row(/^notes/).textContent).toBe("notes")
  expect(row(/^deep/).textContent).toContain("holds documents changed outside MDWN")
})

it("says unsaved edits first on a tab that has both, and draws only their mark", () => {
  const tree = [file("/w/b.md", "2")]
  render(<Rows tree={tree} tabs={[{ path: "/w/b.md", name: "b.md", dirty: true }]} />)
  act(() => { open(tree) })
  const tab = screen.getByRole("tab", { name: "b, unsaved changes, changed outside MDWN" })
  expect(tab.parentElement!.querySelector("[data-testid=changed-mark]")).toBeNull()
})

it("takes the mark away once the document has been in front, until it changes again", () => {
  const tree = [file("/w/a.md", "1"), file("/w/b.md")]
  render(<Rows tree={tree} />)
  const { show } = open(tree)
  act(() => show("/w/a.md"))
  expect(row(/^a/).textContent).toBe("a")
  act(() => show("/w/b.md"))
  expect(row(/^a/).textContent).toBe("a")
  act(() => show("/w/b.md", [file("/w/a.md", "9"), file("/w/b.md")]))
  expect(row(/^a/).textContent).toContain("changed outside")
})

it("does not ask again for a looked-at document that moved", () => {
  const { hook, show } = open([file("/w/a.md", "1", "id")], "/w/a.md")
  act(() => show(null, [file("/w/moved.md", "1", "id")]))
  expect(hook.result.current.anyChanged).toBe(false)
})

it("drops a mark from the document MDWN saves", () => {
  const saved = patchWorkspaceEntryIdentity({ path: "/w", tree: [file("/w/a.md", "1", "old")] } as WorkspaceSnapshot, "/w/a.md", "new")
  expect(open(saved.tree).hook.result.current.anyChanged).toBe(false)
})

it("opens the changed documents one after another, on from the one in front and round to the first", async () => {
  const tree = [file("/w/a.md", "1"), folder("/w/n", [file("/w/n/b.md", "1")]), file("/w/c.md"), file("/w/d.md", "1")]
  const { hook, openDocument, show, front } = open(tree, "/w/c.md")
  for (let step = 0; step < 4; step += 1) {
    act(() => hook.result.current.openNextChanged())
    act(() => show(front()))
  }
  expect(openDocument.mock.calls.map(([path]) => path)).toEqual(["/w/d.md", "/w/a.md", "/w/n/b.md"])
  expect(hook.result.current.anyChanged).toBe(false)
})

it("says how many in one line, and marks no row, when a great many changed at once", () => {
  const many = Array.from({ length: MARKED_ROWS_LIMIT + 1 }, (_, index) => file(`/w/${index}.md`, "1"))
  render(<Rows tree={many} tabs={[{ path: "/w/0.md", name: "0.md" }]} />)
  const { hook } = open(many)
  act(() => hook.rerender({ activePath: null, tree: many }))
  expect(screen.getByText(`${many.length} documents changed outside`)).toBeTruthy()
  expect(row(/^3$/)).toBeTruthy()
  expect(screen.getByRole("tab").getAttribute("aria-label")).toContain("changed outside")
  act(() => screen.getByRole("button", { name: "Clear marks on changed documents" }).click())
  expect(screen.queryByText(/documents changed/)).toBeNull()
  expect(hook.result.current.anyChanged).toBe(false)
})

it("clears a few marks at once by a command, and marks what changes after", () => {
  const { hook, show } = open([file("/w/a.md", "1"), file("/w/b.md", "1")])
  act(() => clearChangedDocuments())
  expect(hook.result.current.anyChanged).toBe(false)
  act(() => show(null, [file("/w/a.md", "1"), file("/w/b.md", "2")]))
  expect(hook.result.current.anyChanged).toBe(true)
})

it("keeps what was looked at, and the marks, over a visit to another folder", () => {
  const here = [file("/w/a.md", "1"), file("/w/b.md", "1")]
  const { hook, openDocument, show } = open(here, "/w/a.md")
  act(() => show("/x/c.md", [file("/x/c.md")]))
  expect(hook.result.current.anyChanged).toBe(false)
  act(() => show(null, here))
  act(() => hook.result.current.openNextChanged())
  expect(openDocument).toHaveBeenCalledExactlyOnceWith("/w/b.md")
})
