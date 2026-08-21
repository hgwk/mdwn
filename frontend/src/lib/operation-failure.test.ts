import { describe, expect, it } from "vitest"

import { actionErrorForSaveIssue, type OperationFailure } from "@/lib/operation-failure"

const failure: OperationFailure = {
  message: "the duplicate did not happen",
  relatedPaths: ["/w/a.md"],
  retryWorkspace: false,
}

describe("actionErrorForSaveIssue", () => {
  it("shows a pathless action when there is no save issue", () => {
    expect(actionErrorForSaveIssue(failure, null)).toBe(failure.message)
  })

  it("attaches an action only to its related save issue", () => {
    expect(actionErrorForSaveIssue(failure, "/w/a.md")).toBe(failure.message)
    expect(actionErrorForSaveIssue(failure, "/w/b.md")).toBeNull()
  })
})
