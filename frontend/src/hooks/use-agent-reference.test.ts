// @vitest-environment jsdom
import { act, cleanup, renderHook } from "@testing-library/react"
import { afterEach, beforeEach, expect, it, vi } from "vitest"

const go = { AgentReference: vi.fn(), SendReference: vi.fn(), TerminalPanes: vi.fn() }
const ClipboardSetText = vi.fn()
const selectedLines = vi.fn()
vi.mock("../../wailsjs/go/main/App", () => go)
vi.mock("../../wailsjs/runtime/runtime", () => ({ ClipboardSetText }))
vi.mock("@/lib/front-editor", () => ({ selectedLines }))
const { useAgentReference } = await import("@/hooks/use-agent-reference")
const { copyReference, sendReference } = await import("@/lib/copy-reference")

const claude = { id: "block:aaaaaa", program: "rex", title: "claude", place: "work · aaaaaa" }
const codex = { id: "%3", program: "tmux", title: "codex", place: "side:0.1" }
const showPanes = vi.fn()
const reportActionError = vi.fn()
let saveDocument = vi.fn(async (_path: string) => true)

const show = (activePath: string | null = "/w/a.md") =>
  renderHook(() => useAgentReference({ activePath, saveDocument, reportActionError }, showPanes)).result

beforeEach(() => {
  vi.resetAllMocks()
  saveDocument = vi.fn(async () => true)
  go.AgentReference.mockImplementation(async (path: string, first: number, last: number) => `@${path}${first ? `#L${first}-${last}` : ""}`)
  go.TerminalPanes.mockResolvedValue([claude, codex])
  ClipboardSetText.mockResolvedValue(true)
  selectedLines.mockReturnValue({ first: 2, last: 3 })
})
afterEach(() => { cleanup(); vi.useRealTimers() })

it("copies the selected lines, counted once the document is on disk", async () => {
  saveDocument = vi.fn(async () => { selectedLines.mockReturnValue({ first: 5, last: 6 }); return true })
  const hook = show()
  await act(async () => hook.current.copySelection())
  expect(saveDocument).toHaveBeenCalledWith("/w/a.md")
  expect(ClipboardSetText).toHaveBeenCalledWith("@/w/a.md#L5-6")
})

it("refers to the whole document when nothing is selected, and from a menu whatever is", async () => {
  const hook = show()
  selectedLines.mockReturnValueOnce(null)
  await act(async () => hook.current.copySelection())
  await act(async () => copyReference("/w/b.md"))
  await act(async () => copyReference("/w/a.md"))
  expect(ClipboardSetText.mock.calls).toEqual([["@/w/a.md"], ["@/w/b.md"], ["@/w/a.md"]])
})

it("refuses a document that could not be saved, whose lines would be others", async () => {
  saveDocument = vi.fn(async () => false)
  const hook = show()
  await act(async () => hook.current.copySelection())
  await act(async () => hook.current.send())
  expect(reportActionError).toHaveBeenCalledTimes(2)
  expect(reportActionError.mock.calls[0][0]).toContain("“a.md” has changes that are not on disk")
  expect(ClipboardSetText).not.toHaveBeenCalled()
  expect(go.TerminalPanes).not.toHaveBeenCalled()
})

it("asks for the panes only when sending, and sends what was selected then to the one chosen", async () => {
  const hook = show()
  expect(go.TerminalPanes).not.toHaveBeenCalled()
  await act(async () => hook.current.send())
  expect(showPanes).toHaveBeenCalledOnce()
  expect(hook.current.panes).toEqual([claude, codex])
  expect(go.SendReference).not.toHaveBeenCalled()

  selectedLines.mockReturnValue({ first: 9, last: 9 })
  await act(async () => hook.current.sendTo(codex))
  expect(go.SendReference).toHaveBeenCalledWith("tmux", "%3", "/w/a.md", 2, 3, "")
  expect(hook.current.notice).toContain("“codex”")
  expect(hook.current.notice).toContain("Press Return there")

  // The same agent is the likeliest one next time.
  await act(async () => hook.current.send())
  expect(hook.current.panes).toEqual([codex, claude])
  expect(hook.current.notice).toBeNull()
})

it("copies instead when there is no pane, and says so", async () => {
  go.TerminalPanes.mockResolvedValue([])
  const hook = show()
  await act(async () => hook.current.send())
  expect(showPanes).not.toHaveBeenCalled()
  expect(ClipboardSetText).toHaveBeenCalledWith("@/w/a.md#L2-3")
  expect(hook.current.notice).toContain("copied instead: @/w/a.md#L2-3")
})

it("tells why a pane did not take it, and does not say it was sent", async () => {
  go.SendReference.mockRejectedValue("that tmux pane is no longer open")
  const hook = show()
  await act(async () => hook.current.send())
  await act(async () => hook.current.sendTo(codex))
  expect(reportActionError).toHaveBeenCalledWith("That tmux pane is no longer open")
  expect(hook.current.notice).toBeNull()
})

it("takes the notice away after a while", async () => {
  vi.useFakeTimers()
  const hook = show()
  await act(async () => hook.current.send())
  await act(async () => hook.current.sendTo(codex))
  expect(hook.current.notice).not.toBeNull()
  await act(async () => vi.advanceTimersByTime(8000))
  expect(hook.current.notice).toBeNull()
})

it("sends the whole of what a menu names, once it is on disk", async () => {
  const hook = show()
  await act(async () => sendReference("/w/b.md"))
  expect(saveDocument).toHaveBeenCalledWith("/w/b.md")
  expect(showPanes).toHaveBeenCalledOnce()
  await act(async () => hook.current.sendTo(codex))
  expect(go.SendReference).toHaveBeenCalledWith("tmux", "%3", "/w/b.md", 0, 0, "")
})
