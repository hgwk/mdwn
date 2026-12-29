// @vitest-environment jsdom
import { cleanup, fireEvent, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

import { show, snapshot, summary } from "@/components/workspace-sidebar.test-support"
import type { WorkspaceSnapshot } from "@/types"

describe("what the sidebar says the folder holds", () => {
  afterEach(cleanup)

  it("names the workspace beside the count and opens another from there", () => {
    const onOpenWorkspace = vi.fn()
    const view = show({ onOpenWorkspace })

    expect(summary(view.container)).toContain("ws")
    expect(summary(view.container)).toContain("2 documents")

    fireEvent.click(screen.getByRole("button", { name: "Open a different folder" }))
    expect(onOpenWorkspace).toHaveBeenCalledTimes(1)
  })

  /** The scan passes symbolic links over on purpose and now says how many, so the
      footer that already counts documents accounts for them in the same breath.
      A sentence that mentioned links unconditionally told that to everyone,
      including the readers who have none. */
  it.each([
    [2, "2 symbolic links skipped"],
    [1, "1 symbolic link skipped"],
  ])("accounts for %i links the scan passed over", (skippedLinks, expected) => {
    const view = show({ snapshot: { ...snapshot, skippedLinks } as unknown as WorkspaceSnapshot })

    expect(summary(view.container)).toContain(expected)
  })

  it("says nothing about links when the scan passed none over", () => {
    const view = show()

    expect(summary(view.container)).not.toMatch(/skipped/i)
  })

  /** A folder the account cannot read is deliberately not allowed to fail the
      whole scan, and the row it leaves behind expands to nothing - measured in
      the running app at mode 000 with a document inside it, indistinguishable
      from an empty folder. Counted apart from the links: one is on purpose and
      the other is not, and calling an unreadable folder a skipped link would say
      the wrong one. */
  it.each([
    [2, "2 folders could not be read"],
    [1, "1 folder could not be read"],
  ])("accounts for %i folders the scan could not read", (unreadableFolders, expected) => {
    const view = show({ snapshot: { ...snapshot, unreadableFolders } as unknown as WorkspaceSnapshot })

    expect(summary(view.container)).toContain(expected)
  })

  /** A named pipe called pipe.md is a Markdown document by its name and nothing
      like one underneath, so the scan passes it over - it has to, because opening
      one waits for a writer and a workspace holding one never finished opening.
      A reader who can see it in Finder is owed the same account as for a link,
      and it is not a link, so it is counted and said separately. */
  it.each([
    [2, "2 entries are not files or folders"],
    [1, "1 entry is not a file or folder"],
  ])("accounts for %i entries that are neither", (skippedEntries, expected) => {
    const view = show({ snapshot: { ...snapshot, skippedEntries } as unknown as WorkspaceSnapshot })

    expect(summary(view.container)).toContain(expected)
  })

  it("says nothing about them when every entry was a file or a folder", () => {
    const view = show()

    expect(summary(view.container)).not.toMatch(/not (a )?files? or/i)
  })

  it("keeps the three accounts apart when all of them happened", () => {
    const view = show({ snapshot: {
      ...snapshot, skippedLinks: 1, unreadableFolders: 1, skippedEntries: 1,
    } as unknown as WorkspaceSnapshot })

    const text = summary(view.container)
    expect(text).toContain("1 symbolic link skipped")
    expect(text).toContain("1 folder could not be read")
    expect(text).toContain("1 entry is not a file or folder")
  })

  it("says nothing about unreadable folders when it could read them all", () => {
    const view = show()

    expect(summary(view.container)).not.toMatch(/could not be read/i)
  })

  it("reports links and unreadable folders separately when both happened", () => {
    const view = show({ snapshot: { ...snapshot, skippedLinks: 1, unreadableFolders: 1 } as unknown as WorkspaceSnapshot })

    expect(summary(view.container)).toContain("1 symbolic link skipped")
    expect(summary(view.container)).toContain("1 folder could not be read")
  })

  /** Measured in the running app with the sidebar dragged to its narrowest, 196px:
      the counts refused to shrink or wrap, so they ran to 212px - sixteen past the
      sidebar's edge and straight across the theme toggle sitting at 159 to 187 -
      and were cut off with no ellipsis to say so, while the folder name beside
      them was squeezed to nothing. Neither may leave the footer. */
  it("keeps the counts inside the footer when the sidebar is at its narrowest", () => {
    show()

    const counts = screen.getByText(/documents/, { selector: "span" })
    expect(counts.className).toContain("truncate")
    expect(counts.className).toContain("min-w-0")
    expect(counts.className).not.toContain("shrink-0")
    expect(counts.className).not.toContain("whitespace-nowrap")
    // Faster than the folder name beside it, so the name is what survives.
    expect(counts.className).toContain("shrink-[4]")
  })
})
