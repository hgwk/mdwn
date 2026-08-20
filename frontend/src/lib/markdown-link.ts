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
