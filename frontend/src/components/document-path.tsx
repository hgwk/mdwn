import { documentPathSegments } from "@/lib/document-path"
import { relativePathSegments } from "@/lib/remap-path"

/** Finder's path bar, in the footer that already carries the open document's
    state. Nothing else in the window says where the document lives: the tree and
    compact tabs omit the suffix whenever their shorter labels are unique and
    can truncate, while this footer always carries the path and real file name.

    Not a navigation surface - it answers "where am I", nothing more. The full
    path is on the element for a reader who wants all of it. */
export function DocumentPath({ workspacePath, documentPath }: { workspacePath: string; documentPath: string }) {
  const fullSegments = relativePathSegments(workspacePath, documentPath)
  const segments = documentPathSegments(workspacePath, documentPath)
  if (!fullSegments?.length || segments.length === 0) return null

  return (
    <div title={documentPath} className="flex min-w-0 items-center text-[11px] text-muted-foreground">
      <span className="sr-only">Open document location: {fullSegments.join(" / ")}</span>
      <span aria-hidden className="flex min-w-0 items-center gap-1">
        {segments.map((segment, index) => (
          // Segment names repeat across a tree, so the index is part of the key.
          <span key={`${index}-${segment}`} className="flex min-w-0 items-center gap-1">
            {index > 0 && <span className="shrink-0 opacity-60">›</span>}
            <span className={index === segments.length - 1 ? "truncate text-foreground" : "truncate"}>{segment}</span>
          </span>
        ))}
      </span>
    </div>
  )
}
