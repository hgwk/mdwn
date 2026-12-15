import { autocompletion, type Completion, type CompletionContext, type CompletionResult } from "@codemirror/autocomplete"

import { documentLocation } from "@/editor/document-location"
import { insideCode } from "@/editor/in-code"
import { headingAnchors } from "@/lib/headings"
import { relativePathSegments } from "@/lib/remap-path"
import type { WorkspaceEntry } from "@/types"

/**
 * Typing a link's target - after "](" - offers the workspace's documents, each
 * as the path from this document to it, and after "](#" this document's
 * headings, so a link to another note is a choice
 * rather than a path recalled and typed. What is inserted is an ordinary
 * relative Markdown link that any other editor follows too.
 */
export function linkCompletion(documents: () => readonly WorkspaceEntry[]) {
  return autocompletion({
    override: [(context) => targets(context, documents())],
    icons: false,
  })
}

export function targets(context: CompletionContext, tree: readonly WorkspaceEntry[]): CompletionResult | null {
  const typed = context.matchBefore(/\]\([^)\s]*/)
  // Not until a character of the target is typed: offered on "](" alone, the
  // list took the Enter that was meant to break the line. Never in code, where
  // "handlers[name](" is a call.
  if (!typed || (typed.text.length === 2 && !context.explicit) || insideCode(context.state, context.pos, -1)) return null
  // "](#" names a heading in this document.
  if (typed.text.startsWith("](#")) {
    const options = headingAnchors(context.state.doc.toString()).filter((heading) => heading.anchor)
      .map((heading): Completion => ({ label: `#${heading.anchor}`, displayLabel: heading.text, detail: "#".repeat(heading.level) }))
    return { from: typed.from + 2, options, validFor: /^#[^)\s]*$/ }
  }
  const location = context.state.facet(documentLocation)
  const here = location && relativePathSegments(location.workspacePath, location.documentPath)
  if (!here?.length) return null
  const options: Completion[] = []
  for (const entry of files(tree)) {
    const there = entry.relative.split(/[\\/]/)
    if (there.join("/") === here.join("/")) continue
    options.push({
      label: hrefBetween(here, there),
      displayLabel: entry.name,
      detail: there.length > 1 ? there.slice(0, -1).join("/") : undefined,
    })
  }
  // Not past a "#": that asks for headings, which a fresh query offers.
  return { from: typed.from + 2, options, validFor: /^(?:[^)#\s][^)\s]*)?$/ }
}

function* files(tree: readonly WorkspaceEntry[]): Generator<WorkspaceEntry> {
  for (const entry of tree) {
    if (entry.isDir) yield* files(entry.children ?? [])
    else yield entry
  }
}

/** The relative link from the document at `from` to the file at `to`, both as
    path segments under the workspace. A space is written as %20, since a bare
    one would end the link. */
export function hrefBetween(from: readonly string[], to: readonly string[]): string {
  const folder = from.slice(0, -1)
  let shared = 0
  while (shared < folder.length && shared < to.length - 1 && folder[shared] === to[shared]) shared += 1
  const up = folder.slice(shared).map(() => "..")
  return [...up, ...to.slice(shared)].map((part) => part.replace(/ /g, "%20")).join("/")
}
