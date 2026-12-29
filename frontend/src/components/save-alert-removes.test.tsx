// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, expect, it } from "vitest"

import { SaveAlert } from "@/components/save-alert"
import type { DocumentSaveIssue } from "@/lib/document-save-issue"

const noOpProps = { onResolve: () => {}, onRestore: () => {}, onRetry: () => {}, onDismiss: () => {} }
const conflict: DocumentSaveIssue = {
  path: "/w/note.md", kind: "conflict", message: "changed", diskContent: "disk", diskVersion: "v2", diskIdentity: "id",
}

afterEach(cleanup)

it("says how many lines keeping the reader's own takes off the disk, when it does", () => {
  const { rerender } = render(<SaveAlert {...noOpProps} issue={conflict} removes={27} />)
  expect(screen.getByRole("alert").textContent).toContain("Keeping yours removes 27 lines that are only on disk.")
  rerender(<SaveAlert {...noOpProps} issue={conflict} removes={1} />)
  expect(screen.getByRole("alert").textContent).toContain("Keeping yours removes 1 line that is only on disk.")
  rerender(<SaveAlert {...noOpProps} issue={conflict} removes={0} />)
  expect(screen.getByRole("alert").textContent).not.toContain("Keeping yours")
  rerender(<SaveAlert {...noOpProps} issue={{ path: conflict.path, kind: "missing", message: "gone" }} removes={3} />)
  expect(screen.getByRole("alert").textContent).not.toContain("Keeping yours")
})
