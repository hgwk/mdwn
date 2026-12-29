// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react"
import { beforeEach, describe, expect, it } from "vitest"

import { bindings, deferred, document, openedWorkspace, resetBindings, workspace } from "./use-workspace.test-support"

const { useWorkspace } = await import("@/hooks/use-workspace")

const named = (name: string) => ({ ...document, path: `/w/${name}`, name })
const [front, slow, other] = ["front.md", "slow.md", "other.md"].map(named)

describe("a document that is slow to open", () => {
  const reads = new Map<string, ReturnType<typeof deferred<typeof document>>>()
  beforeEach(() => {
    resetBindings()
    reads.clear()
    bindings.OpenWorkspace.mockResolvedValue(openedWorkspace(workspace))
    bindings.ReopenWorkspace.mockResolvedValue(workspace)
    bindings.ReadDocument.mockImplementation((path: string) => reads.get(path)?.promise ?? Promise.resolve(named(path.slice(3))))
  })

  async function withFrontOpen() {
    const view = renderHook(() => useWorkspace())
    await act(async () => { await view.result.current.openWorkspace() })
    await act(async () => { await view.result.current.openDocument(front.path) })
    reads.set(slow.path, deferred())
    let opening!: Promise<unknown>
    act(() => { opening = view.result.current.openDocument(slow.path) })
    const arrive = () => act(async () => { reads.get(slow.path)!.resolve(slow); await opening })
    return { now: () => view.result.current, opening, arrive }
  }

  it("leaves the one before in front, and says which is on its way, until it is there", async () => {
    const { now, arrive } = await withFrontOpen()
    expect(now().activePath).toBe(front.path)
    expect(now().openingPath).toBe(slow.path)

    await arrive()
    expect(now().activePath).toBe(slow.path)
    expect(now().openingPath).toBeNull()
  })

  it("has what is typed wait for it when the reader chose it, not when a program opened it", async () => {
    const { now, arrive } = await withFrontOpen()
    expect(now().typingWaits).toBe(true)
    await arrive()
    expect(now().typingWaits).toBe(false)

    const answer = deferred<never>()
    bindings.OpenFile.mockReturnValue(answer.promise)
    act(() => { void now().openFile("/w/other.md") })
    await act(async () => {})
    expect(now().openingPath).toBe("/w/other.md")
    expect(now().typingWaits).toBe(false)
  })

  it("stays behind another opened meanwhile, in a tab of its own", async () => {
    const { now, arrive } = await withFrontOpen()
    await act(async () => { await now().openDocument(other.path) })
    expect(now().activePath).toBe(other.path)
    expect(now().openingPath).toBeNull()

    await arrive()
    expect(now().activePath).toBe(other.path)
    expect(now().documents.map(({ path }) => path)).toEqual([front.path, slow.path, other.path])
  })

  it("stays behind the tab the reader went back to", async () => {
    const { now, arrive } = await withFrontOpen()
    act(() => now().activateDocument(front.path))
    expect(now().openingPath).toBeNull()

    await arrive()
    expect(now().activePath).toBe(front.path)
  })

  it("leaves the one before in front when it cannot be read", async () => {
    const { now, opening } = await withFrontOpen()
    await act(async () => { reads.get(slow.path)!.reject(new Error("the drive went")); await opening })

    expect(now().activePath).toBe(front.path)
    expect(now().openingPath).toBeNull()
    expect(now().error).toContain("the drive went")
  })

  it("comes to the front though the one before was closed meanwhile", async () => {
    const { now, arrive } = await withFrontOpen()
    await act(async () => { await now().closeDocument(front.path) })
    expect(now().activePath).toBeNull()
    expect(now().openingPath).toBe(slow.path)

    await arrive()
    expect(now().activePath).toBe(slow.path)
  })

  it("is forgotten with the folder it was in", async () => {
    const { now, arrive } = await withFrontOpen()
    await act(async () => { await now().openWorkspace() })
    expect(now().openingPath).toBeNull()

    await arrive()
    expect(now().activePath).toBeNull()
  })

  it("is the same for one opened from outside the window", async () => {
    const { now } = await withFrontOpen()
    // The reader's own choice would keep its place before it.
    act(() => now().activateDocument(front.path))
    bindings.OpenFile.mockResolvedValue({ documentIdentity: "o", workspaceIdentity: "w" })
    const reading = deferred<typeof document>()
    bindings.ReadExternalFile.mockReturnValue(reading.promise)
    let opening!: Promise<unknown>
    await act(async () => { opening = now().openFile("/elsewhere/to/other.md") })
    expect(now().openingPath).toBe("/elsewhere/to/other.md")

    act(() => now().activateDocument(front.path))
    await act(async () => { reading.resolve(other); await opening })
    expect(now().activePath).toBe(front.path)
    expect(now().documents.map(({ path }) => path)).toContain(other.path)
  })
})
