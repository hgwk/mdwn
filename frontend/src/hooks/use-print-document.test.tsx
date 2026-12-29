// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react"
import { afterEach, beforeEach, expect, it, vi } from "vitest"

const printDocument = vi.fn()
vi.mock("@/editor/print-document", () => ({ printDocument }))

import { usePrintDocument } from "@/hooks/use-print-document"

const open = (name: string, content: string) => ({
  snapshot: { path: "/w" }, activePath: `/w/${name}`, reportActionError: vi.fn(),
  documents: [{ path: `/w/${name}`, name, content }],
}) as unknown as Parameters<typeof usePrintDocument>[0]

let ready = () => {}, closed = () => {}
beforeEach(() => {
  printDocument.mockImplementation((_: unknown, onReady: () => void) => new Promise<void>((resolve) => { ready = onReady; closed = resolve }))
})
afterEach(() => { printDocument.mockReset() })
const asked = () => vi.waitFor(() => expect(printDocument).toHaveBeenCalled())

it("prints the text there was at the press, and says so until the dialog opens", async () => {
  const { result, rerender } = renderHook(usePrintDocument, { initialProps: open("a.md", "before") })
  act(() => result.current.print())
  expect(result.current.preparing).toBe("/w/a.md")
  rerender(open("b.md", "after"))
  await act(asked)
  expect(printDocument.mock.calls[0][0]).toMatchObject({ content: "before", title: "a.md" })
  expect(result.current.preparing).toBe("/w/a.md")
  act(() => ready())
  expect(result.current.preparing).toBeNull()
})

it("asks once however often it is pressed, and again when the dialog has closed", async () => {
  const { result } = renderHook(usePrintDocument, { initialProps: open("a.md", "text") })
  act(() => { result.current.print(); result.current.print() })
  await act(asked)
  act(() => ready())
  act(() => result.current.print())
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 80)) })
  expect(printDocument).toHaveBeenCalledTimes(1)
  expect(result.current.preparing).toBeNull()
  await act(async () => closed())
  act(() => result.current.print())
  await act(() => vi.waitFor(() => expect(printDocument).toHaveBeenCalledTimes(2)))
})

it("says why it could not, and no longer that it is being prepared", async () => {
  const workspace = open("a.md", "text")
  printDocument.mockRejectedValue(new Error("no window"))
  const { result } = renderHook(usePrintDocument, { initialProps: workspace })
  act(() => result.current.print())
  await act(() => vi.waitFor(() => expect(workspace.reportActionError).toHaveBeenCalledWith("no window")))
  expect(result.current.preparing).toBeNull()
})
