import { documentPathSegments } from "@/lib/document-path"
import { relativePathSegments } from "@/lib/remap-path"
import { t } from "@/lib/i18n"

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
  const folders = segments.slice(0, -1)
  const name = segments[segments.length - 1]

  return (
    <div title={documentPath} className="flex min-w-0 items-center text-[11px] text-muted-foreground">
      {/* The breadcrumb above is decoration for the eye, so this is the only text
          a screen reader gets here. It used to read "Open document location: …",
          which invited an action this surface does not have and never had - there
          is nothing in this footer to open it with, as the note above says. It
          states where the document is instead. */}
      <span className="sr-only">{t("Document location: {path}", { path: fullSegments.join(" / ") })}</span>
      {/* The folders as one run rather than one span each. Shrunk separately they
          each collapsed to nothing while their separators stayed, so a narrow
          window showed "› › the-name.md" - arrows pointing at what had been
          dropped. As one string the beginning of the path survives instead, which
          is the part that says where you are. */}
      <span aria-hidden className="flex min-w-0 items-center gap-1">
        {folders.length > 0 && (
          <>
            <span className="truncate">{folders.join(" › ")}</span>
            <span className="shrink-0 opacity-60">›</span>
          </>
        )}
        {/* The name gives way last. At the narrowest window MDWN allows, with the
            sidebar at its widest, the parts of a deep path shared 158px equally
            and the document's own name got 50 of them - unreadable, in the one
            place that promises to say it. It holds its width until it alone
            cannot fit, and truncates then. */}
        <span className="max-w-full shrink-0 truncate text-foreground">{name}</span>
      </span>
    </div>
  )
}
