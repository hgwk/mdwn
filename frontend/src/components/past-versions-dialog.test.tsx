// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, expect, it, vi } from "vitest"

import { PastVersionsDialog } from "@/components/past-versions-dialog"
import { versionTime } from "@/lib/version-time"

afterEach(cleanup)
const versions = [{ id: "new", modifiedAt: 1_790_000_000_000 }, { id: "old", modifiedAt: 1_700_000_000_000 }]

it("chooses a version by when it was written", () => {
  const onChoose = vi.fn()
  render(<PastVersionsDialog open versions={versions} onOpenChange={() => {}} onChoose={onChoose} />)
  expect(screen.getAllByRole("option").map((option) => option.textContent)).toEqual(versions.map((version) => versionTime(version.modifiedAt)))
  fireEvent.change(screen.getByRole("combobox"), { target: { value: versionTime(1_700_000_000_000) } })
  fireEvent.keyDown(screen.getByRole("combobox"), { key: "Enter" })
  expect(onChoose).toHaveBeenCalledExactlyOnceWith("old")
})

it("says there are none yet", () => {
  render(<PastVersionsDialog open versions={[]} onOpenChange={() => {}} onChoose={() => {}} />)
  expect(screen.getByRole("status").textContent).toMatch(/No past versions yet/)
})
