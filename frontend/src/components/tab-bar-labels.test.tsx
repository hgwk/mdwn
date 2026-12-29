// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it } from "vitest"

import { TabBar } from "@/components/tab-bar"
import type { DocumentSession } from "@/types"

const document = (name: string, path: string) => ({
  name, path, content: "", version: "v1", dirty: false,
}) as DocumentSession

function show(documents: DocumentSession[], activePath = documents[0]?.path ?? null) {
  return render(<TabBar onMove={() => {}} documents={documents} activePath={activePath} onActivate={() => {}} onClose={() => {}} />)
}

afterEach(cleanup)

describe("TabBar document labels", () => {
  it("distinguishes two open documents that share a name", () => {
    show([
      document("risky.md", "/w/risky.md"),
      document("risky.md", "/w/archive/risky.md"),
    ], "/w/risky.md")

    const labels = screen.getAllByRole("tab").map((tab) => tab.textContent)
    expect(new Set(labels).size).toBe(2)
    expect(labels).toContain("archive/risky")
  })

  it("uses the shortest unique ancestor when immediate parents also match", () => {
    show([
      document("risky.md", "/w/team/archive/risky.md"),
      document("risky.md", "/w/other/archive/risky.md"),
    ])

    expect(screen.getByRole("tab", { name: "team/archive/risky" })).toBeTruthy()
    expect(screen.getByRole("tab", { name: "other/archive/risky" })).toBeTruthy()
  })

  it("handles Windows separators while disambiguating nested documents", () => {
    const separator = String.fromCharCode(92)
    show([
      document("risky.md", ["C:", "w", "team", "archive", "risky.md"].join(separator)),
      document("risky.md", ["C:", "w", "other", "archive", "risky.md"].join(separator)),
    ])

    expect(screen.getByRole("tab", { name: "team/archive/risky" })).toBeTruthy()
    expect(screen.getByRole("tab", { name: "other/archive/risky" })).toBeTruthy()
  })

  it("falls back to extensions when two formats share a stem and folder", () => {
    show([
      document("guide.md", "/w/guide.md"),
      document("guide.markdown", "/w/guide.markdown"),
    ])

    expect(screen.getByRole("tab", { name: "guide.md" })).toBeTruthy()
    expect(screen.getByRole("tab", { name: "guide.markdown" })).toBeTruthy()
  })

  it("gives duplicate close controls the same unique context as their tabs", () => {
    show([
      document("risky.md", "/w/team/risky.md"),
      document("risky.md", "/w/other/risky.md"),
    ])

    expect(screen.getByRole("button", { name: "Close team/risky" })).toBeTruthy()
    expect(screen.getByRole("button", { name: "Close other/risky" })).toBeTruthy()
  })

  it("gives every tab its full path to hover", () => {
    show([document("alpha.md", "/w/alpha.md")])

    expect(screen.getByRole("tab", { selected: true }).title).toBe("/w/alpha.md")
  })
})
