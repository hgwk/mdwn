// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

import { SetIconDialog } from "@/components/set-icon-dialog"
import type { WorkspaceEntry } from "@/types"

vi.mock("../../wailsjs/go/main/App", () => ({ ShowCharacterPalette: vi.fn(async () => {}) }))

const entry = {
  name: "notes", path: "/w/notes", relative: "notes",
  isDir: true, label: 0, identity: "folder-id", children: [],
} as unknown as WorkspaceEntry

describe("SetIconDialog", () => {
  afterEach(cleanup)

  it("keeps a complete multi-codepoint emoji", () => {
    render(<SetIconDialog entry={entry} onOpenChange={() => {}} onSet={async () => {}} />)

    fireEvent.change(screen.getByRole("textbox", { name: "Icon character" }), {
      target: { value: "x👨‍👩‍👧‍👦" },
    })

    expect((screen.getByRole("textbox") as HTMLInputElement).value).toBe("👨‍👩‍👧‍👦")
  })

  it("stays open with its refusal when setting the icon fails", async () => {
    const onSet = vi.fn().mockRejectedValue(new Error("the system refused the icon"))
    render(<SetIconDialog entry={entry} onOpenChange={() => {}} onSet={onSet} />)
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "📓" } })

    fireEvent.click(screen.getByRole("button", { name: "Set" }))

    await waitFor(() => expect(screen.getByRole("alert").textContent).toMatch(/refused/))
    expect((screen.getByRole("textbox") as HTMLInputElement).value).toBe("📓")
  })

  it("submits only once while the native icon operation is pending", () => {
    const onSet = vi.fn(() => new Promise<void>(() => {}))
    render(<SetIconDialog entry={entry} onOpenChange={() => {}} onSet={onSet} />)
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "📓" } })
    const form = screen.getByRole("textbox").closest("form")!

    fireEvent.submit(form)
    fireEvent.submit(form)

    expect(onSet).toHaveBeenCalledOnce()
    expect(screen.getByRole("button", { name: "Setting…" })).toHaveProperty("disabled", true)
  })
})
