import { describe, expect, it } from "vitest"

import { insertInOpenOrder } from "@/lib/open-order"

interface Tab { path: string }
const tab = (path: string): Tab => ({ path })
const paths = (tabs: Tab[]) => tabs.map((item) => item.path)

/** A document's tab is placed where the reader asked for it, not where its read
    from disk happened to finish. Measured in the app: clicking five documents in
    the order alpha, beta, gamma, delta, epsilon produced the tabs
    epsilon, alpha, gamma, beta, delta on one run and beta, epsilon, gamma, delta,
    alpha on the next. */
describe("placing a tab that has finished opening", () => {
  it("appends when nothing clicked later is here yet", () => {
    const current = [tab("/w/a.md")]

    expect(paths(insertInOpenOrder(current, tab("/w/b.md"), ["/w/a.md", "/w/b.md"]))).toEqual(
      ["/w/a.md", "/w/b.md"],
    )
  })

  it("goes before a document that was clicked later but arrived first", () => {
    const current = [tab("/w/c.md")]

    expect(paths(insertInOpenOrder(current, tab("/w/b.md"), ["/w/b.md", "/w/c.md"]))).toEqual(
      ["/w/b.md", "/w/c.md"],
    )
  })

  it("puts a whole burst back in the order it was clicked, whatever order it arrives in", () => {
    const clicked = ["/w/a.md", "/w/b.md", "/w/c.md", "/w/d.md", "/w/e.md"]
    let open: Tab[] = []

    for (const path of ["/w/e.md", "/w/a.md", "/w/c.md", "/w/b.md", "/w/d.md"]) {
      open = insertInOpenOrder(open, tab(path), clicked)
    }

    expect(paths(open)).toEqual(clicked)
  })

  /** A document opened another way - from Finder, or restored with the workspace
      - is not in the sequence. It must not be shuffled by one that is. */
  it("leaves a document that was opened another way where it is", () => {
    const current = [tab("/w/finder.md"), tab("/w/c.md")]

    expect(paths(insertInOpenOrder(current, tab("/w/b.md"), ["/w/b.md", "/w/c.md"]))).toEqual(
      ["/w/finder.md", "/w/b.md", "/w/c.md"],
    )
  })

  it("appends a document that is not in the sequence at all", () => {
    const current = [tab("/w/a.md")]

    expect(paths(insertInOpenOrder(current, tab("/w/x.md"), ["/w/a.md"]))).toEqual(
      ["/w/a.md", "/w/x.md"],
    )
  })
})
