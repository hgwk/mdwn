import { describe, expect, it } from "vitest"

import {
  isPermanentWorkspacePathError,
  isPickerSelectionCancelled,
  isOutsideActiveWorkspaceError,
} from "@/lib/native-error-contract"

describe("native error contracts", () => {
  it("forgets only a confirmed non-folder workspace path", () => {
    expect(isPermanentWorkspacePathError(new Error('workspace folder is missing: "notes" is not a folder'))).toBe(true)
    expect(isPermanentWorkspacePathError(new Error('workspace folder is unavailable: "is not a folder"'))).toBe(false)
    expect(isPermanentWorkspacePathError(new Error('workspace folder is missing: "notes is not a folder"'))).toBe(false)
  })

  it("recognises only the two native picker cancellations", () => {
    expect(isPickerSelectionCancelled(new Error("folder selection cancelled"))).toBe(true)
    expect(isPickerSelectionCancelled(new Error("icon selection cancelled"))).toBe(true)
    expect(isPickerSelectionCancelled(new Error('workspace folder is unavailable: "selection cancelled"'))).toBe(false)
    expect(isPickerSelectionCancelled(new Error("selection cancelled by the filesystem"))).toBe(false)
  })

  it("recognises only the quoted outside-workspace refusal", () => {
    expect(isOutsideActiveWorkspaceError(new Error('"note.md" is outside the active workspace'))).toBe(true)
    expect(isOutsideActiveWorkspaceError(new Error('"is outside the active workspace.md" cannot be read'))).toBe(false)
    expect(isOutsideActiveWorkspaceError(new Error('"note.md" changed before the file could be opened'))).toBe(false)
  })
})
