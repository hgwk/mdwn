import { describe, expect, it } from "vitest"

import {
  classifyDocumentSaveFailure,
  isRetryableDocumentSaveIssue,
  type DocumentSaveIssueKind,
} from "@/lib/document-save-issue"

const path = "/work/notes/note.md"

describe("classifyDocumentSaveFailure", () => {
  it("separates a recreated-file explanation from the conflict sentence", () => {
    expect(classifyDocumentSaveFailure(path, new Error('"note.md" changed on disk since it was opened: a file exists there again'))).toEqual({
      path,
      kind: "conflict",
      message: '"note.md" changed on disk since it was opened',
      detail: "a file exists there again",
    })
  })

  it("recognizes the plain conflict and missing-file contracts", () => {
    expect(classifyDocumentSaveFailure(path, "Error: document changed on disk").kind).toBe("conflict")
    expect(classifyDocumentSaveFailure(path, 'Error: "note.md" is no longer on disk')).toMatchObject({
      kind: "missing",
      message: '"note.md" is no longer on disk',
    })
  })

  it.each([
    ['workspace folder is unavailable: "notes"', "workspace-unavailable", "notes"],
    ['workspace folder was replaced: "notes"', "workspace-replaced", "notes"],
    ["workspace directory changed", "workspace-replaced", undefined],
    ["workspace folder is missing: notes", "workspace-unavailable", "notes"],
    ['workspace folder is missing: "note.md" is not a folder', "workspace-missing", "note.md"],
  ] as const)("classifies workspace topology: %s", (failure, kind, locationName) => {
    const issue = classifyDocumentSaveFailure(path, new Error(failure))
    expect(issue.kind).toBe(kind)
    expect(issue.locationName).toBe(locationName)
  })

  it("recognizes the explicit parent-folder sentinel", () => {
    expect(classifyDocumentSaveFailure(path, 'Error: "notes" parent folder is missing from the workspace')).toMatchObject({
      kind: "parent-missing",
      locationName: "notes",
    })
    expect(classifyDocumentSaveFailure(path, 'parent folder is missing from the workspace: "notes"')).toMatchObject({
      kind: "parent-missing",
      locationName: "notes",
    })
  })

  it("disambiguates the legacy item-missing phrase using the document basename", () => {
    expect(classifyDocumentSaveFailure(path, '"note.md" is no longer in this workspace').kind).toBe("missing")
    expect(classifyDocumentSaveFailure(path, '"notes" is no longer in this workspace')).toMatchObject({
      kind: "parent-missing",
      locationName: "notes",
    })
  })

  it("knows a long name as the backend shortens it", () => {
    // What Claude Code calls the file it hands an editor: 54 characters.
    const name = "claude-prompt-3532d3f6-87ca-414b-8cb2-bf49f4a49710.md"
    const shown = `"${name.slice(0, 48)}…"`
    expect(classifyDocumentSaveFailure(`/tmp/${name}`, `${shown} is no longer in this workspace`).kind).toBe("missing")
    expect(classifyDocumentSaveFailure(`/tmp/${name}`, `${shown} is read-only`).kind).toBe("read-only")
    expect(classifyDocumentSaveFailure("/tmp/note.md", `${shown} is no longer in this workspace`).kind).toBe("parent-missing")
  })

  it("parses escaped Go-quoted names instead of splitting their syntax", () => {
    const quotedName = JSON.stringify('a"b.md')
    expect(classifyDocumentSaveFailure('/work/a"b.md', `${quotedName} is no longer in this workspace`).kind).toBe("missing")
    expect(classifyDocumentSaveFailure("/work/note.md", '"a\\x20b" parent folder is missing from the workspace')).toMatchObject({
      kind: "parent-missing",
      locationName: "a b",
    })
  })

  it("compares Windows document names without case sensitivity", () => {
    expect(classifyDocumentSaveFailure("C:\\Work\\Note.md", '"note.md" is no longer in this workspace').kind).toBe("missing")
  })

  it("keeps read-only and unknown failures distinct and display-ready", () => {
    expect(classifyDocumentSaveFailure(path, new Error('"note.md" is read-only')).kind).toBe("read-only")
    expect(classifyDocumentSaveFailure(path, new Error('"note.md" is open in another program')).kind).toBe("locked")
    expect(classifyDocumentSaveFailure(path, new Error('"note.md" is open in another program: "my \\"tool\\""')))
      .toMatchObject({ kind: "locked", program: 'my "tool"' })
    expect(classifyDocumentSaveFailure(path, new Error('"note.md" is open in another programme')).kind).toBe("generic")
    expect(classifyDocumentSaveFailure(path, new Error("permission denied"))).toEqual({
      path,
      kind: "generic",
      message: "permission denied",
    })
  })

  it("preserves an unavailable workspace permission detail", () => {
    expect(classifyDocumentSaveFailure(path, 'workspace folder is unavailable: "notes": permission denied')).toMatchObject({
      kind: "workspace-unavailable", locationName: "notes", detail: "permission denied",
    })
  })

  // A document refused for its size is not a save failure, and must not raise a
  // recovery banner telling the reader their edit is the only copy left - there
  // is no edit, because the document never opened.
  it("does not mistake a too-large refusal for a recovery case", () => {
    const refusal = new Error(
      'Error: "huge.md" is larger than MDWN can open: it is 128 MB and the limit is 64 MB',
    )
    const issue = classifyDocumentSaveFailure("/work/notes/huge.md", refusal)
    expect(issue.kind).toBe("generic")
    expect(isRetryableDocumentSaveIssue(issue.kind)).toBe(false)
    expect(issue.message).toContain("is larger than MDWN can open")
  })

  it("does not treat an arbitrary sentence containing changed on disk as a conflict", () => {
    expect(classifyDocumentSaveFailure(path, "the disk label changed on disk 2").kind).toBe("generic")
  })

  it.each([
    '"draft is read-only.md" cannot be written here',
    '"x is no longer on disk.md" cannot be written here',
    '"workspace folder is unavailable.md" cannot be written here',
    '"draft is open in another program.md" cannot be written here',
  ])("does not read a sentinel out of a quoted filename: %s", (failure) => {
    const filename = JSON.parse(failure.slice(0, failure.indexOf('" ') + 1)) as string
    expect(classifyDocumentSaveFailure(`/work/${filename}`, failure).kind).toBe("generic")
  })
})

/** Measured in the running app: a document inside a folder chmod'ed 500 failed
    to save with “locked-folder/doc.md” could not be saved. Cannot be written
    here: permission denied - the generic kind, which offers no Retry save
    button, while autosave has already stopped for that document because a save
    issue is recorded. The reader could only recover by knowing to press Cmd+S.
    A folder without write permission is what "its folder is read-only" already
    says, and that kind is retryable, so the same situation now gets the same
    answer whichever way the permission was refused. */
describe("a write refused for permissions", () => {
  const path = "/work/note.md"

  it("is the read-only kind, so the strip offers a retry", () => {
    const issue = classifyDocumentSaveFailure(path, new Error('"note.md" cannot be written here: permission denied'))

    expect(issue.kind).toBe("read-only")
    expect(isRetryableDocumentSaveIssue(issue.kind)).toBe(true)
  })

  it("leaves a write refused for other reasons alone", () => {
    const issue = classifyDocumentSaveFailure(path, new Error('"note.md" cannot be written here: no space left on device'))

    expect(issue.kind).toBe("generic")
  })

  it("does not claim read-only when nothing said why the write failed", () => {
    expect(classifyDocumentSaveFailure(path, new Error('"note.md" cannot be written here')).kind).toBe("generic")
  })
})

describe("document save issue recovery policy", () => {
  it.each([
    ["conflict", false], ["missing", false], ["workspace-unavailable", true],
    ["workspace-missing", true], ["parent-missing", true], ["workspace-replaced", true],
    ["read-only", true], ["locked", true], ["generic", false],
  ] satisfies [DocumentSaveIssueKind, boolean][])("keeps %s retry policy in one contract", (kind, retryable) => {
    expect(isRetryableDocumentSaveIssue(kind)).toBe(retryable)
  })
})
