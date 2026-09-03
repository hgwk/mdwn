import { shortenName } from "@/lib/display-name"
import { formatAbsolutePath, parseAbsolutePath, pathSegments, relativePathSegments } from "@/lib/remap-path"

export const OPEN_MARKDOWN_LINK_EVENT = "mdwn:open-markdown-link"

export interface OpenMarkdownLinkDetail {
  href: string
}

export interface ResolvedMarkdownLink {
  path: string
  fragment: string | null
}

const schemePattern = /^[a-z][a-z\d+.-]*:/i

export function isLocalMarkdownHref(href: string): boolean {
  if (href.startsWith("//") || schemePattern.test(href)) return false
  const rawPath = href.split(/[?#]/, 1)[0]
  let path: string
  try {
    path = decodeURIComponent(rawPath)
  } catch {
    return false
  }
  if (path.startsWith("//") || schemePattern.test(path)) return false
  return /\.(?:md|markdown)$/i.test(path)
}

export function resolveMarkdownLink(
  workspacePath: string,
  currentPath: string,
  href: string,
): ResolvedMarkdownLink | null {
  const hashIndex = href.indexOf("#")
  const beforeFragment = hashIndex < 0 ? href : href.slice(0, hashIndex)
  const rawPath = beforeFragment.split("?", 1)[0]
  let linked: string
  try {
    linked = decodeURIComponent(rawPath)
  } catch {
    return null
  }
  if (schemePattern.test(linked) || linked.startsWith("//") || linked.startsWith("\\\\")) return null
  if (!/\.(?:md|markdown)$/i.test(linked)) return null

  const root = parseAbsolutePath(workspacePath)
  const currentInside = relativePathSegments(workspacePath, currentPath)
  if (!root || !currentInside?.length) return null
  const normalizedLink = root.flavor === "windows" ? linked.replaceAll("\\", "/") : linked
  const workspaceRelative = normalizedLink.startsWith("/")
  const resolved = workspaceRelative ? [...root.segments] : [...root.segments, ...currentInside.slice(0, -1)]
  for (const part of pathSegments(normalizedLink.replace(/^\/+/, ""), root.flavor)) {
    if (part === ".") continue
    if (part === "..") {
      if (resolved.length <= root.segments.length) return null
      resolved.pop()
    } else {
      resolved.push(part)
    }
  }

  const fragment = hashIndex < 0 ? null : decodeMarkdownFragment(href.slice(hashIndex + 1))
  return { path: formatAbsolutePath(root, resolved), fragment }
}

export function decodeMarkdownFragment(encodedFragment: string): string | null {
  try {
    return decodeURIComponent(encodedFragment) || null
  } catch {
    return null
  }
}

/** Scrolls the preview to a fragment, and answers whether the reader arrived.
 *
 *  The caller retries this while it is false, because the renderer fills the
 *  preview in pieces: a heading exists long before the content above it does.
 *  Returning as soon as the element was found made "found" mean "arrived", and
 *  the retry stopped on the first attempt - measured in the app on a link of the
 *  form other.md#target-heading, the pane scrolled to 153 of a possible 1057 and
 *  left the heading at 1200, far below the view, where it stayed.
 *
 *  The pane passed in is the scroller: both callers hand over the element that
 *  also carries the preview's own scroll handler. */
export function scrollMarkdownFragment(preview: HTMLElement, fragment: string): boolean {
  const identified = Array.from(preview.querySelectorAll<HTMLElement>("[id], a[name]"))
    .find((element) => element.id === fragment || element.getAttribute("name") === fragment)
  const target = identified ?? findHeading(preview, fragment)
  if (!target) return false
  target.scrollIntoView({ block: "start" })
  return arrivedAt(preview, target)
}

/** Whether the target is somewhere the reader can see, or as close as the pane
    can bring it - a heading at the very end cannot reach the top of the view,
    and waiting for it to would never finish. */
function arrivedAt(preview: HTMLElement, target: HTMLElement): boolean {
  const pane = preview.getBoundingClientRect()
  const box = target.getBoundingClientRect()
  if (box.top >= pane.top - 4 && box.top < pane.bottom) return true
  return preview.scrollTop >= preview.scrollHeight - preview.clientHeight - 1
}

function findHeading(preview: HTMLElement, fragment: string): HTMLElement | undefined {
  const occurrences = new Map<string, number>()
  return Array.from(preview.querySelectorAll<HTMLElement>("h1, h2, h3, h4, h5, h6")).find((heading) => {
    const base = headingSlug(heading.textContent ?? "")
    const duplicate = occurrences.get(base) ?? 0
    occurrences.set(base, duplicate + 1)
    return (duplicate ? `${base}-${duplicate}` : base) === fragment
  })
}

function headingSlug(value: string): string {
  return value.trim().toLowerCase().replace(/[^\p{L}\p{N}\s_-]/gu, "").replace(/\s+/g, "-")
}

/** What the reader is told about a link the app will not follow.

    Every branch of the preview's link handler calls preventDefault first, and
    three of them then returned without a word. Measured in the running app on a
    document of six links: a Markdown file that is not there answered "nowhere.md
    is no longer in this workspace", while a text file sitting beside the document
    and a file:// address each did nothing at all and said nothing - a deliberate
    refusal the reader cannot see reads as an app whose links are broken.

    Bounded from the front. This lands in a banner that has been made unbounded
    once before by a name that was really a path, and the scheme at the start is
    what makes a link refused, so the front is the identifying end here. */
export function refusedLinkMessage(href: string): string {
  return `\u201C${shortenName(href)}\u201D is not a link MDWN opens: it follows Markdown documents in this workspace, web addresses and email addresses.`
}

/**
 * Set while a link is taking the reader to a fragment in another document, and
 * read once by the preview that arrives.
 *
 * Both want to say where the new document is scrolled to. The remembered place
 * restores a frame after the preview is ready, which is after the fragment has
 * been found, so the place wins and the reader lands where the pane happened to
 * be rather than where they clicked. Worse, the fragment's own scroll is what
 * the place recorded: measured in the app on other.md#target-heading, the pane
 * scrolled to the heading, the scroll handler wrote that down while the preview
 * was still short, and the restore then pulled it back to the first paragraph -
 * 153 of a possible 1057, with the heading left at 1200.
 *
 * A one-shot rather than a parameter because the two are strangers: the link
 * hook opens a document, and some preview later decides what to do about it.
 */
let openingAtFragment = false

export function openDocumentAtFragment(): void {
  openingAtFragment = true
}

export function readerAskedForAFragment(): boolean {
  const asked = openingAtFragment
  openingAtFragment = false
  return asked
}
