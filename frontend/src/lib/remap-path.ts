export type PathFlavor = "posix" | "windows"

export interface AbsolutePathParts {
  flavor: PathFlavor
  separator: "/" | "\\"
  anchor: string
  anchorKey: string
  drive: boolean
  segments: string[]
}

const drivePathPattern = /^[a-z]:[\\/]/i
const uncPathPattern = /^[\\/]{2}[^\\/]+[\\/][^\\/]+(?:[\\/]|$)/

export function remapPath(path: string, oldPath: string, newPath: string, directory: boolean) {
  const oldRoot = parseAbsolutePath(oldPath)
  if (oldRoot) {
    const inside = relativePathSegments(oldPath, path)
    if (inside === null || (!directory && inside.length)) return path
    const newRoot = parseAbsolutePath(newPath)
    if (!newRoot || newRoot.flavor !== oldRoot.flavor) return inside.length ? path : newPath
    return formatAbsolutePath(newRoot, [...newRoot.segments, ...inside])
  }

  if (path === oldPath) return newPath
  if (!directory || !path.startsWith(oldPath)) return path
  const boundary = path.at(oldPath.length)
  return boundary === "/" || boundary === "\\" ? newPath + path.slice(oldPath.length) : path
}

export function remapPathMap<T>(source: Map<string, T>, oldPath: string, newPath: string, directory: boolean) {
  const remapped = new Map<string, T>()
  for (const [path, value] of source) remapped.set(remapPath(path, oldPath, newPath, directory), value)
  source.clear()
  for (const [path, value] of remapped) source.set(path, value)
}

export function pathName(path: string) {
  const parsed = parseAbsolutePath(path)
  if (parsed) return parsed.segments.at(-1) ?? parsed.anchor
  return path.split(/[\\/]/).at(-1) ?? path
}

export function isSameOrDescendant(path: string, parent: string) {
  const parsedParent = parseAbsolutePath(parent)
  if (parsedParent) return relativePathSegments(parent, path) !== null
  if (path === parent) return true
  if (!path.startsWith(parent)) return false
  const boundary = path.at(parent.length)
  return boundary === "/" || boundary === "\\"
}

export function pathFlavor(path: string): PathFlavor {
  return drivePathPattern.test(path) || uncPathPattern.test(path) ? "windows" : "posix"
}

export function parseAbsolutePath(path: string, flavor = pathFlavor(path)): AbsolutePathParts | null {
  const separator = flavor === "windows" && path.includes("\\") ? "\\" : "/"
  if (flavor === "posix") {
    if (!path.startsWith("/")) return null
    const segments = normalizeSegments(path.split("/"))
    if (!segments) return null
    return {
      flavor,
      separator,
      anchor: "/",
      anchorKey: "/",
      drive: false,
      segments,
    }
  }

  const normalized = path.replaceAll("\\", "/")
  const drive = normalized.match(/^([a-z]:)\//i)
  if (drive) {
    const segments = normalizeSegments(normalized.slice(drive[0].length).split("/"))
    if (!segments) return null
    return {
      flavor,
      separator,
      anchor: drive[1],
      anchorKey: drive[1].toLowerCase(),
      drive: true,
      segments,
    }
  }

  if (!normalized.startsWith("//")) return null
  const [server, share, ...rawSegments] = normalized.slice(2).split("/").filter(Boolean)
  if (!server || !share) return null
  const segments = normalizeSegments(rawSegments)
  if (!segments) return null
  return {
    flavor,
    separator,
    anchor: `${separator}${separator}${server}${separator}${share}`,
    anchorKey: `//${server}/${share}`.toLowerCase(),
    drive: false,
    segments,
  }
}

export function relativePathSegments(parent: string, path: string): string[] | null {
  const root = parseAbsolutePath(parent)
  if (!root) return null
  const candidate = parseAbsolutePath(path, root.flavor)
  if (!candidate || !samePathPart(root.anchorKey, candidate.anchorKey, root.flavor)) return null
  if (candidate.segments.length < root.segments.length) return null
  if (!root.segments.every((part, index) => samePathPart(part, candidate.segments[index], root.flavor))) return null
  return candidate.segments.slice(root.segments.length)
}

export function formatAbsolutePath(root: AbsolutePathParts, segments: string[]): string {
  if (root.flavor === "posix") return `/${segments.join("/")}`
  if (root.drive) return `${root.anchor}${root.separator}${segments.join(root.separator)}`
  return `${root.anchor}${segments.length ? root.separator + segments.join(root.separator) : ""}`
}

export function pathSegments(path: string, flavor = pathFlavor(path)): string[] {
  return (flavor === "windows" ? path.replaceAll("\\", "/") : path).split("/").filter(Boolean)
}

/** Whether two path segments name the same thing.
 *
 * Compared composed, because a filesystem does not care which spelling it was
 * handed. macOS resolves 보도자료 written as syllables and the same word written
 * as jamo to one folder - HFS+ stored the decomposed form, APFS keeps whatever it
 * is given, and the lookup ignores the difference. Comparing the strings as they
 * arrive made the app the only party that thought they were two places: a
 * favorite stored under one spelling vanished when the tree was scanned under the
 * other, a rename left the open tabs pointing at the old one, and the prompt that
 * asks whether an open document lives inside a folder going to Trash answered no.
 *
 * Only for comparing. Nothing here is written back to disk, so a name still
 * reaches the filesystem exactly as the reader typed it.
 */
function samePathPart(left: string, right: string, flavor: PathFlavor): boolean {
  const a = left.normalize("NFC")
  const b = right.normalize("NFC")
  return flavor === "windows" ? a.toLowerCase() === b.toLowerCase() : a === b
}

function normalizeSegments(parts: string[]): string[] | null {
  const normalized: string[] = []
  for (const part of parts) {
    if (!part || part === ".") continue
    if (part === "..") {
      if (!normalized.length) return null
      normalized.pop()
    } else {
      normalized.push(part)
    }
  }
  return normalized
}
