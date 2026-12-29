// @vitest-environment jsdom
import { act, cleanup, fireEvent, render } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { DOCUMENT_PANEL_ID } from "@/components/tab-bar"
import { HeldTyping } from "@/components/held-typing"
import { SourceMarkdownEditor } from "@/components/source-markdown-editor"
import { forgetEditorPositions } from "@/lib/editor-position"
import { deliverTyping } from "@/lib/held-typing"
import { bindings, deferred, resetBindings } from "./use-workspace.test-support"

const { useWorkspace } = await import("@/hooks/use-workspace")

let now!: ReturnType<typeof useWorkspace>
const disk: Record<string, string> = {}
const read = (path: string) => ({ path, name: path.slice(3), content: disk[path], version: disk[path], identity: path, readOnly: false })

/** The window as document-pane.tsx puts it together, without what is beside it. */
function Window() {
  now = useWorkspace()
  const front = now.documents.find(({ path }) => path === now.activePath)
  return (
    <section id={DOCUMENT_PANEL_ID} role="tabpanel">
      {now.openingPath && now.typingWaits && (
        <HeldTyping key={now.openingPath} path={now.openingPath} onTyped={deliverTyping.bind(null, now.openingPath)} onRefused={now.reportActionError}
          onStay={front && (() => now.activateDocument(front.path))} />
      )}
      {front && (
        <SourceMarkdownEditor key={now.sessionIdForPath(front.path)} documentSession={now.sessionIdForPath(front.path)}
          content={front.content} documents={[]} location={{ workspacePath: "/w", documentPath: front.path }}
          onChange={(text) => now.updateDocument(front.path, text)} />
      )}
    </section>
  )
}
const settle = () => act(async () => { await new Promise((done) => setTimeout(done, 20)) })
const type = (words: string) => { (document.activeElement as HTMLTextAreaElement).value += words }

async function started(files: Record<string, string>) {
  for (const path of Object.keys(disk)) delete disk[path]
  Object.assign(disk, files)
  const tree = Object.keys(files).map((path) => ({ name: path.slice(3), path, relative: path.slice(3), isDir: false, label: 0, identity: path }))
  const snapshot = { path: "/w", name: "w", identity: "root", entries: [], tree }
  bindings.OpenWorkspace.mockResolvedValue({ workspace: snapshot, workspaceIdentity: "w" })
  bindings.ReopenWorkspace.mockResolvedValue(snapshot)
  bindings.RefreshWorkspace.mockResolvedValue(snapshot)
  bindings.ReadDocument.mockImplementation(async (path: string) => read(path))
  bindings.OpenFile.mockResolvedValue({ documentIdentity: "", workspaceIdentity: "" })
  bindings.ReadExternalFile.mockImplementation(async (path: string) => read(path))
  bindings.SaveDocument.mockImplementation(async (path: string, content: string) => { disk[path] = content; return read(path) })
  render(<Window />)
  await act(async () => { await now.openWorkspace() })
  await act(async () => { await now.openDocument("/w/front.md") })
  act(() => document.querySelector<HTMLElement>(".cm-content")!.focus())
}
/** Chosen by the reader, and not there until told. */
function chosenSlowly(path: string) {
  const reading = deferred<ReturnType<typeof read>>()
  bindings.ReadDocument.mockImplementationOnce(() => reading.promise)
  act(() => void now.openDocument(path))
  return reading
}
beforeEach(() => { resetBindings(); forgetEditorPositions() })
afterEach(() => { cleanup(); vi.useRealTimers() })

it("has what was typed as an edit once the document arrives in a tab behind", async () => {
  await started({ "/w/front.md": "front", "/w/a.md": "a", "/w/other.md": "other" })
  const reading = chosenSlowly("/w/a.md")
  type("typed ")
  await act(async () => { await now.openDocument("/w/other.md") })
  await act(async () => { reading.resolve(read("/w/a.md")) })
  await settle()
  expect(now.documents.find(({ path }) => path === "/w/a.md")?.content).toBe("typed a")
})

it("does not quit at once over what was typed for a document on its way", async () => {
  await started({ "/w/front.md": "front", "/w/b.md": "b" })
  const reading = chosenSlowly("/w/b.md")
  type("typed ")
  act(() => void now.quitApplication())
  await settle()
  expect(bindings.QuitApplication).not.toHaveBeenCalled()
  // Not left on its way for the next test.
  await act(async () => { reading.resolve(read("/w/b.md")) })
  await vi.waitFor(() => expect(bindings.QuitApplication).toHaveBeenCalled())
})

it("does not put it into another file that has the name later", async () => {
  await started({ "/w/front.md": "front", "/w/c.md": "c" })
  const reading = chosenSlowly("/w/c.md")
  type("old words ")
  await act(async () => { reading.reject(new Error("cannot be read")) })
  disk["/w/c.md"] = "another document"
  bindings.ReadDocument.mockImplementation(async (path: string) => ({ ...read(path), identity: "another file" }))
  await act(async () => { await now.openDocument("/w/c.md") })
  await settle()
  expect(now.documents.find(({ path }) => path === "/w/c.md")?.content).toBe("another document")
  expect(now.error).toContain("were not put into it")
  expect(bindings.RemoveRecoveryCopy).not.toHaveBeenCalled()
})

it("keeps the reader's choice when a program opens another before the first key", async () => {
  await started({ "/w/front.md": "front", "/w/d.md": "d", "/w/program.md": "program" })
  const reading = chosenSlowly("/w/d.md")
  await act(async () => { await now.openFile("/w/program.md") })
  expect([now.activePath, now.openingPath, now.typingWaits]).toEqual(["/w/front.md", "/w/d.md", true])
  await act(async () => { reading.resolve(read("/w/d.md")) })
  await settle()
  expect(now.activePath).toBe("/w/d.md")
})

it("quits once the document has come and what was typed for it is saved", async () => {
  await started({ "/w/front.md": "front", "/w/e.md": "one\r\ntwo\r\n" })
  const reading = chosenSlowly("/w/e.md")
  type("typed\n")
  act(() => void now.quitApplication())
  await act(async () => { reading.resolve(read("/w/e.md")) })
  await vi.waitFor(() => expect(bindings.QuitApplication).toHaveBeenCalled())
  expect(disk["/w/e.md"]).toBe("typed\r\none\r\ntwo\r\n")
})

it("quits over one that fails only once a copy of the text is on disk", async () => {
  await started({ "/w/front.md": "front", "/w/f.md": "f" })
  const reading = chosenSlowly("/w/f.md")
  type("typed ")
  const keeping = deferred<string>()
  bindings.KeepRecoveryCopy.mockReturnValue(keeping.promise)
  act(() => void now.quitApplication())
  await act(async () => { reading.reject(new Error("cannot be read")) })
  await act(async () => { await new Promise((done) => setTimeout(done, 300)) })
  expect(bindings.KeepRecoveryCopy).toHaveBeenCalledWith("", expect.objectContaining({ path: "/w/f (typed while opening).md", content: "typed ", unopened: true }))
  expect(bindings.QuitApplication).not.toHaveBeenCalled()
  await act(async () => { keeping.resolve("copy") })
  await vi.waitFor(() => expect(bindings.QuitApplication).toHaveBeenCalled())
})

it("asks before closing a tab behind that was never looked at", async () => {
  await started({ "/w/front.md": "front", "/w/g.md": "g", "/w/other.md": "other" })
  const reading = chosenSlowly("/w/g.md")
  type("typed ")
  await act(async () => { await now.openDocument("/w/other.md") })
  bindings.SaveDocument.mockRejectedValue(new Error("the disk is full"))
  await act(async () => { reading.resolve(read("/w/g.md")) })
  await settle()
  await act(async () => { void now.closeDocument("/w/g.md"); await new Promise((done) => setTimeout(done, 50)) })
  expect(now.documents.map(({ path }) => path)).toContain("/w/g.md")
  expect(now.unsavedAction ?? now.saveIssue).not.toBeNull()
})

it("puts it into the same file when that opens after all, before what is typed then, and drops the copy", async () => {
  await started({ "/w/front.md": "front", "/w/h.md": "h" })
  bindings.KeepRecoveryCopy.mockResolvedValue("copy")
  const reading = chosenSlowly("/w/h.md")
  type("first ")
  await act(async () => { reading.reject(new Error("cannot be read")) })
  expect(now.error).toContain("The 6 characters you typed for it will go into it when it opens")
  const again = chosenSlowly("/w/h.md")
  type("second ")
  await act(async () => { again.resolve(read("/w/h.md")) })
  await settle()
  expect(now.documents.find(({ path }) => path === "/w/h.md")?.content).toBe("first second h")
  expect(bindings.RemoveRecoveryCopy).toHaveBeenCalledWith("copy")
})

it("does not let a program take the folder away while the reader's choice is on its way", async () => {
  await started({ "/w/front.md": "front", "/w/i.md": "i" })
  const reading = chosenSlowly("/w/i.md")
  bindings.ReadExternalFile.mockRejectedValue('"/far/x.md" is outside the active workspace')
  let said: unknown
  await act(async () => { said = await now.openFile("/far/x.md") })
  expect(said).toEqual({ failure: "something else was opened in MDWN first" })
  expect(bindings.ActivateOpenedFile).not.toHaveBeenCalled()
  await act(async () => { reading.resolve(read("/w/i.md")) })
  expect(now.activePath).toBe("/w/i.md")
})

it("still says that a picture was not taken once the document is there to paste it into", async () => {
  await started({ "/w/front.md": "front", "/w/p.md": "there" })
  const reading = chosenSlowly("/w/p.md")
  const files = [new File(["x"], "x.png", { type: "image/png" })]
  act(() => void fireEvent.paste(document.activeElement!, { clipboardData: { files, getData: () => "" } }))
  type("words ")
  await act(async () => { reading.resolve(read("/w/p.md")) })
  await settle()
  expect(now.activePath).toBe("/w/p.md")
  expect(now.actionError).toContain("Paste it again")
  expect(now.documents.map(({ content }) => content)).toEqual(["front", "words there"])
})

describe("a drive that does not answer", () => {
  const after = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms) })
  async function typedFor(path: string) {
    await started({ "/w/front.md": "front", [path]: "there", "/w/far.md": "far" })
    let ids = 0
    bindings.KeepRecoveryCopy.mockImplementation(async (id: string) => id || `copy ${ids += 1}`)
    vi.useFakeTimers()
    const reading = chosenSlowly(path)
    type("typed ")
    return reading
  }
  const lastCopy = () => bindings.KeepRecoveryCopy.mock.lastCall as [string, { content: string; path: string }] | undefined

  it("keeps a copy after five seconds and brings it up to date, and drops it when the document comes", async () => {
    const reading = await typedFor("/w/j.md")
    await after(4000)
    expect(bindings.KeepRecoveryCopy).not.toHaveBeenCalled()
    await after(3000)
    expect(lastCopy()).toEqual(["", expect.objectContaining({ path: "/w/j (typed while opening).md", content: "typed ", unopened: true })])
    type("more ")
    await after(3000)
    expect(lastCopy()).toEqual(["copy 1", expect.objectContaining({ content: "typed more " })])
    const written = bindings.KeepRecoveryCopy.mock.calls.length
    await after(5000)
    expect(bindings.KeepRecoveryCopy).toHaveBeenCalledTimes(written)

    await act(async () => { reading.resolve(read("/w/j.md")) })
    await after(1000)
    expect(now.documents.find(({ path }) => path === "/w/j.md")?.content).toBe("typed more there")
    expect(bindings.RemoveRecoveryCopy.mock.calls).toEqual([["copy 1"]])
  })

  it("lets the reader quit once a copy has the text and the wait has been told", async () => {
    await typedFor("/w/k.md")
    act(() => void now.quitApplication())
    await after(100)
    expect(lastCopy()?.[1].content).toBe("typed ")
    await after(5900)
    expect(now.unsavedAction?.waiting).toBe("can be called off")
    expect(bindings.QuitApplication).not.toHaveBeenCalled()
    await after(3000)
    expect(bindings.QuitApplication).toHaveBeenCalledOnce()
    expect(bindings.RemoveRecoveryCopy).not.toHaveBeenCalled()
  })

  it("lets them quit over a new document that is never made", async () => {
    const reading = await typedFor("/w/o.md")
    await act(async () => { reading.resolve(read("/w/o.md")) })
    await after(1000)
    // As the dialog has it while the file is being made.
    const field = document.body.appendChild(document.createElement("textarea"))
    field.dataset.typedFor = "/w/sub/new.md"
    field.value = "first words"
    act(() => void now.quitApplication())
    await after(9000)
    field.remove()
    expect(lastCopy()?.[1]).toMatchObject({ path: "/w/sub/new (typed while opening).md", workspace: "/w/sub", content: "first words" })
    expect(bindings.QuitApplication).toHaveBeenCalledOnce()
  })

  it("does not let them while no copy could be made", async () => {
    const reading = await typedFor("/w/l.md")
    bindings.KeepRecoveryCopy.mockRejectedValue(new Error("the disk is full"))
    act(() => void now.quitApplication())
    await after(20_000)
    expect(bindings.QuitApplication).not.toHaveBeenCalled()
    await act(async () => { reading.resolve(read("/w/l.md")) })
    await after(2000)
    expect(bindings.QuitApplication).toHaveBeenCalledOnce()
    expect(disk["/w/l.md"]).toBe("typed there")
  })

  it("puts the text in once when it answers after quitting was called off", async () => {
    const reading = await typedFor("/w/m.md")
    act(() => void now.quitApplication())
    await after(6000)
    await act(async () => { await now.resolveUnsavedAction("cancel") })
    await after(10_000)
    expect(bindings.QuitApplication).not.toHaveBeenCalled()
    await act(async () => { reading.resolve(read("/w/m.md")) })
    await after(2000)
    expect(disk["/w/m.md"]).toBe("typed there")
    expect(bindings.RemoveRecoveryCopy.mock.calls).toEqual([["copy 1"]])
  })

  it("has it go in once when the folder was left, and the document is opened there later", async () => {
    const reading = await typedFor("/w/n.md")
    bindings.OpenWorkspace.mockResolvedValue({ workspace: { path: "/x", name: "x", identity: "x", entries: [], tree: [] }, workspaceIdentity: "x" })
    bindings.ActivateOpenedWorkspace.mockResolvedValue({ workspace: { path: "/x", name: "x", identity: "x", entries: [], tree: [] } })
    act(() => void now.openWorkspace())
    await after(9000)
    expect(now.snapshot?.path).toBe("/x")
    await act(async () => { reading.resolve(read("/w/n.md")) })
    await after(1000)
    expect(now.documents).toEqual([])
    // Nothing is on its way any more, so quitting has nothing to wait for.
    act(() => void now.quitApplication())
    await after(100)
    expect(bindings.QuitApplication).toHaveBeenCalledOnce()
    await act(async () => { await now.openDocument("/w/n.md") })
    await after(1000)
    expect(now.documents.find(({ path }) => path === "/w/n.md")?.content).toBe("typed there")
    expect(bindings.RemoveRecoveryCopy.mock.calls).toEqual([["copy 1"]])
  })
})
