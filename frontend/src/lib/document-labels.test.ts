import { describe, expect, it } from "vitest"

import { tabLabels } from "@/lib/document-labels"
import type { DocumentSession } from "@/types"

const doc = (path: string): DocumentSession =>
  ({ path, name: path.split("/").pop()! }) as DocumentSession

const labelsFor = (...paths: string[]) => tabLabels(paths.map(doc))

/** Tabs are labelled by this, and so is the comparison dialog, and nothing
    tested it. The rule it implements is worth stating: show the document's name
    without its extension, and add only as much of its folder path as it takes to
    tell it apart from the others that are open. */
describe("labelling open documents", () => {
  it("shows the bare name when nothing else shares it", () => {
    expect(labelsFor("/w/report.md", "/w/notes.md")).toEqual(["report", "notes"])
  })

  it("adds the folder when two documents share a name", () => {
    expect(labelsFor("/w/january/report.md", "/w/february/report.md"))
      .toEqual(["january/report", "february/report"])
  })

  it("adds as many folders as it takes and no more", () => {
    expect(labelsFor("/w/a/x/report.md", "/w/b/x/report.md"))
      .toEqual(["a/x/report", "b/x/report"])
  })

  it("leaves the documents that are already unique alone", () => {
    expect(labelsFor("/w/january/report.md", "/w/february/report.md", "/w/notes.md"))
      .toEqual(["january/report", "february/report", "notes"])
  })

  /** Both extensions are documents MDWN opens, so two files in one folder can
      differ by nothing else. There is no folder path that separates them and the
      extension is the whole answer. */
  it("falls back to the extension for two in the same folder", () => {
    expect(labelsFor("/w/january/report.md", "/w/january/report.markdown"))
      .toEqual(["report.md", "report.markdown"])
  })

  /** The case that broke it. Deepening the folder path cannot separate two
      documents in the same folder, and the loop kept deepening anyway until it
      ran out of ancestors - which is the top of the filesystem. The first label
      became the whole absolute path, in a tab capped at max-w-52 that truncates
      from the end, so the reader saw "private/tmp/claude-501/…" and nothing that
      names the document; the second lost its folder entirely. Measured with
      tabLabels directly. */
  it("never puts a path from outside the workspace in a label", () => {
    const labels = labelsFor(
      "/private/tmp/scratch/ws/january/report.md",
      "/private/tmp/scratch/ws/january/report.markdown",
      "/private/tmp/scratch/ws/february/report.md",
    )

    for (const label of labels) {
      expect(label).not.toContain("private")
      expect(label).not.toContain("tmp")
      expect(label).not.toContain("scratch")
    }
    expect(new Set(labels).size).toBe(labels.length)
    // The middle one keeps no folder on purpose: "report.markdown" is already
    // unique among the three, and the rule is only as much path as it takes. Its
    // neighbour needs "january/" because another open document is also called
    // report.md.
    expect(labels).toEqual(["january/report.md", "report.markdown", "february/report"])
  })

  it("keeps every label distinct whichever way they collide", () => {
    const labels = labelsFor(
      "/w/a/report.md", "/w/a/report.markdown", "/w/b/report.md", "/w/b/report.markdown",
    )

    expect(new Set(labels).size).toBe(4)
    for (const label of labels) expect(label).not.toContain("/w/")
  })
})
