import { relativePathSegments } from "@/lib/remap-path"

/** The folder chain from the workspace down to the open document, ending with
    the document's real name - suffix included, which is the one place in the
    window that shows it. Returns nothing rather than guessing when the document
    is not inside this workspace.

    A path deeper than `keep` folders loses its leading segments to a single "…",
    because the end of a path is the part that identifies the document. */
export function documentPathSegments(workspacePath: string, documentPath: string, keep = 4): string[] {
  if (!workspacePath || !documentPath) return []
  const inside = relativePathSegments(workspacePath, documentPath)
  if (!inside?.length) return []
  if (inside.length <= keep) return inside
  return ["…", ...inside.slice(-keep)]
}
