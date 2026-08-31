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

export function scrollMarkdownFragment(preview: HTMLElement, fragment: string): boolean {
  const identified = Array.from(preview.querySelectorAll<HTMLElement>("[id], a[name]"))
    .find((element) => element.id === fragment || element.getAttribute("name") === fragment)
  const target = identified ?? findHeading(preview, fragment)
  target?.scrollIntoView({ block: "start" })
  return Boolean(target)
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
