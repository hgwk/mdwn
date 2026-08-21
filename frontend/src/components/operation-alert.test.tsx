// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, expect, it, vi } from "vitest"

import { OperationAlert } from "@/components/operation-alert"

afterEach(cleanup)

it("shows and independently dismisses an action error", () => {
  const onDismiss = vi.fn()
  render(<OperationAlert message="Error: Folder creation was refused" onRetry={() => {}} onDismiss={onDismiss} />)

  expect(screen.getByRole("alert").textContent).toMatch(/folder creation was refused/i)
  fireEvent.click(screen.getByRole("button", { name: /dismiss action error/i }))
  expect(onDismiss).toHaveBeenCalledOnce()
})

it("uses a neutral marker and offers a folder-list retry after an applied change", () => {
  const onRetry = vi.fn()
  render(
    <OperationAlert
      message="The folder was created, but the list could not be refreshed."
      retryable
      onRetry={onRetry}
      onDismiss={() => {}}
    />,
  )

  expect(screen.getByRole("alert").querySelector("[data-kind='warning']")?.className).toContain("bg-spine")
  fireEvent.click(screen.getByRole("button", { name: /retry folder list/i }))
  expect(onRetry).toHaveBeenCalledOnce()
})
