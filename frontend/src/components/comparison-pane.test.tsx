// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, expect, it, vi } from "vitest"

import { ComparisonDialog } from "@/components/comparison-dialog"
import { ComparisonPane } from "@/components/comparison-pane"

const pane = <ComparisonPane left={{ label: "a.md", content: "a" }} right={{ label: "b.md", content: "b" }} onClose={vi.fn()} />
const drawn = () => screen.queryByRole("region", { name: "Comparing a.md with b.md" })

afterEach(cleanup)

it("draws the comparison when its code arrives", async () => {
  render(pane)
  await vi.waitFor(() => expect(drawn()).toBeTruthy())
})

it("draws it at once when the other document was chosen in the dialog", async () => {
  vi.resetModules()
  const dialog = (await import("@/components/comparison-dialog")).ComparisonDialog as typeof ComparisonDialog
  const { ComparisonPane: Fresh } = await import("@/components/comparison-pane")
  const Dialog = dialog
  render(<Dialog open activeLabel="a.md" candidates={[{ path: "b", label: "b.md" }]} onOpenChange={vi.fn()} onCompare={vi.fn()} />)
  await import("@/components/document-comparison")
  await Promise.resolve()
  cleanup()

  render(<Fresh left={{ label: "a.md", content: "a" }} right={{ label: "b.md", content: "b" }} onClose={vi.fn()} />)

  expect(drawn()).toBeTruthy()
})
