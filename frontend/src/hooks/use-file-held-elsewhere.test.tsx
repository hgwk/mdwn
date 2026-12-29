// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { bindings, document, resetBindings, workspace } from "./use-workspace.test-support"

const { useWorkspace } = await import("./use-workspace")
const { useRecoveryCopies } = await import("./use-recovery-copies")

// Loaded when first needed, which no made-up clock waits for.
await import("@/lib/merge-changes")

const held = new Error('"note.md" is open in another program: "bash"')
const saved = (content: string) => ({ ...document, content, version: "v2" })

/** `slow-command >> note.md`: replacing the file would send the rest nowhere. */
describe("a document another program is still writing", () => {
  beforeEach(() => {
    vi.useFakeTimers()
    resetBindings()
    bindings.ReopenWorkspace.mockResolvedValue(workspace)
    bindings.ReadDocument.mockResolvedValue({ ...document })
    bindings.KeepRecoveryCopy.mockResolvedValue("copy-1")
    bindings.RemoveRecoveryCopy.mockResolvedValue(undefined)
    bindings.SaveDocument.mockRejectedValue(held)
  })
  afterEach(() => vi.useRealTimers())

  const pass = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms) })
  async function typed() {
    const { result } = renderHook(() => {
      const open = useWorkspace()
      useRecoveryCopies(open)
      return open
    })
    await act(async () => { await result.current.openRecentFolder("/w") })
    await act(async () => { await result.current.openDocument(document.path) })
    act(() => result.current.updateDocument(document.path, "typed"))
    return () => result.current
  }

  it("is tried again without a word, and saved once the program is done", async () => {
    const now = await typed()
    await pass(3000)
    expect(bindings.SaveDocument.mock.calls.length).toBeGreaterThan(1)
    expect(now().saveIssue).toBeNull()
    expect(now().saveStateForPath(document.path)).toBe("Edited")

    bindings.SaveDocument.mockResolvedValue(saved("typed"))
    await pass(900)
    expect(now().documents[0]).toMatchObject({ content: "typed", dirty: false })
  })

  it("has a recovery copy from the second save it stops, until one lands", async () => {
    const now = await typed()
    await pass(3000)
    expect(now().saveIssue).toBeNull()
    expect(bindings.KeepRecoveryCopy.mock.calls).toEqual([["", expect.objectContaining({ content: "typed" })]])

    bindings.SaveDocument.mockResolvedValue(saved("typed"))
    await pass(900)
    expect(bindings.RemoveRecoveryCopy.mock.calls).toEqual([["copy-1"]])
  })

  it("has no recovery copy when it stops one save only, however often that happens", async () => {
    const now = await typed()
    for (const text of ["typed on", "typed on and on"]) {
      bindings.SaveDocument.mockReset().mockRejectedValueOnce(held)
        // Never settled: typed into again before the save is back.
        .mockImplementation(async (_path: string, content: string) => {
          now().updateDocument(document.path, text)
          return saved(content)
        })
      await pass(1700)
    }
    expect(now().documents[0].content).toBe("typed on and on")
    expect(bindings.KeepRecoveryCopy).not.toHaveBeenCalled()
  })

  it("is told of after five seconds, with a recovery copy, and still saves by itself", async () => {
    const now = await typed()
    await pass(5000)
    expect(now().saveIssue).toBeNull()
    await pass(1500)
    expect(now().saveIssue).toMatchObject({ kind: "locked", program: "bash" })
    await pass(10)
    expect(bindings.KeepRecoveryCopy.mock.calls).toEqual([["", expect.objectContaining({ content: "typed" })]])

    bindings.SaveDocument.mockResolvedValue(saved("typed"))
    await pass(1100)
    expect(now().saveIssue).toBeNull()
    expect(now().documents[0].dirty).toBe(false)
    expect(bindings.RemoveRecoveryCopy.mock.calls).toEqual([["copy-1"]])
  })

  it("is told of at once when the reader asks for the save", async () => {
    const now = await typed()
    await act(async () => { await now().saveDocument(document.path) })
    expect(now().saveIssue).toMatchObject({ kind: "locked", program: "bash" })

    bindings.SaveDocument.mockResolvedValue(saved("typed"))
    await pass(1100)
    expect(now().saveIssue).toBeNull()
    expect(now().documents[0].dirty).toBe(false)
  })

  it("does not come back once dismissed", async () => {
    const now = await typed()
    await pass(7000)
    act(() => now().dismissError(document.path))
    await pass(5000)
    expect(now().saveIssue).toBeNull()
  })

  it("takes in what the program wrote meanwhile, as often as it writes", async () => {
    const start = "# A\n\none\n\ntwo\n\nthree\n"
    let disk = { ...document, content: start, version: "d0" }
    bindings.ReadDocument.mockImplementation(async () => ({ ...disk }))
    bindings.SaveDocument.mockImplementation(async (_path: string, content: string, version: string) => {
      if (version !== disk.version) throw new Error('"note.md" changed on disk since it was opened')
      if (disk.version !== "d7") throw held
      return disk = { ...disk, content, version: "ours" }
    })
    const now = await typed()
    act(() => now().updateDocument(document.path, start.replace("one", "one, typed")))
    for (let line = 1; line <= 7; line += 1) {
      disk = { ...disk, content: `${disk.content}line ${line}\n`, version: `d${line}` }
      await pass(2500)
      expect(now().saveIssue?.kind ?? "locked").toBe("locked")
    }
    await pass(2500)
    expect(now().documents[0]).toMatchObject({ dirty: false, content: `${start.replace("one", "one, typed")}${[1, 2, 3, 4, 5, 6, 7].map((line) => `line ${line}\n`).join("")}` })
  })

  it("begins the five seconds again for another program later", async () => {
    const now = await typed()
    await pass(3000)
    bindings.SaveDocument.mockResolvedValue(saved("typed"))
    await pass(4000)
    bindings.SaveDocument.mockRejectedValue(held)
    act(() => now().updateDocument(document.path, "typed again"))
    await pass(3000)
    expect(now().saveIssue).toBeNull()
  })

  /** What the reader chose was forgotten a second later, and asked again. */
  describe("when a conflict is answered while it writes", () => {
    const ours = "# A\n\none, typed\n\ntwo\n"
    async function asked(theirs: string) {
      const disk = { ...document, content: theirs, version: "d1", identity: "id-d1" }
      const now = await typed()
      act(() => now().updateDocument(document.path, ours))
      bindings.ReadDocument.mockResolvedValue(disk)
      bindings.SaveDocument.mockImplementation(async (_path: string, _content: string, version: string) => {
        throw version === disk.version ? held : new Error('"note.md" changed on disk since it was opened')
      })
      await pass(2500)
      expect(now().saveIssue?.kind).toBe("conflict")
      return { now, disk }
    }

    it("saves the version kept once it is done, without asking again", async () => {
      const { now } = await asked("another text altogether\n")
      await act(async () => { await now().resolveConflict(document.path, "keepMine") })
      await pass(4000)
      expect(now().saveIssue).toMatchObject({ kind: "locked", program: "bash" })

      bindings.SaveDocument.mockResolvedValue({ ...document, content: ours, version: "v2" })
      await pass(1100)
      expect(bindings.SaveDocument.mock.lastCall).toEqual([document.path, ours, "d1", "id-d1"])
      expect(now().saveIssue).toBeNull()
      expect(now().documents[0]).toMatchObject({ content: ours, dirty: false })
    })

    it("asks again when it writes more after the answer", async () => {
      const { now } = await asked("another text altogether\n")
      await act(async () => { await now().resolveConflict(document.path, "keepMine") })
      bindings.ReadDocument.mockResolvedValue({ ...document, content: "and more\n", version: "d2" })
      bindings.SaveDocument.mockRejectedValue(new Error('"note.md" changed on disk since it was opened'))
      await pass(2500)
      expect(now().saveIssue).toMatchObject({ kind: "conflict", diskContent: "and more\n" })
      expect(now().documents[0]).toMatchObject({ content: ours, dirty: true })
    })

    it("saves both changes once it is done", async () => {
      const { now } = await asked("another text altogether\n")
      const both = { text: "both\n", changes: [{ from: 0, to: ours.length, insert: "both\n" }] }
      await act(async () => { await now().keepBoth(now().saveIssue!, ours, both) })
      expect(now().documents[0]).toMatchObject({ content: "both\n", dirty: true })
      await pass(4000)
      expect(now().saveIssue?.kind).toBe("locked")

      bindings.SaveDocument.mockResolvedValue({ ...document, content: "both\n", version: "v2" })
      await pass(1100)
      expect(bindings.SaveDocument.mock.lastCall).toEqual([document.path, "both\n", "d1", "id-d1"])
      expect(now().documents[0]).toMatchObject({ content: "both\n", dirty: false })
    })
  })
})
