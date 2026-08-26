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

/** Which one gives way when the strip is too narrow. Two footers in this window
    had that question unanswered and broke differently for it - one hid the file
    name it promises to carry, the other ran its counts across a control. Here the
    message yields and the way out stays: measured at 1280, 900 and 760px, the
    message shrank from 1194 to 674 while Dismiss held its 24px and stayed inside.
    A message that refused to shrink would push the button off the end, and an
    alert with no way to dismiss it is a trap rather than a notice. */
it("shrinks the message rather than the way out of it", () => {
  render(<OperationAlert message="Error: something went wrong" onRetry={() => {}} onDismiss={() => {}} />)

  const strip = screen.getByRole("alert")
  const message = [...strip.querySelectorAll("span")].find((s) => s.textContent?.includes("something"))!
  expect(message.className).toContain("flex-1")
  expect(message.className).toContain("min-w-0")
  expect(message.className).not.toContain("shrink-0")
})
