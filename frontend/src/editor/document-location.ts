import { Facet } from "@codemirror/state"

import { relativePathSegments } from "@/lib/remap-path"

/** Where the document in the editor lives, so what it names relative to itself
    - a picture beside it - can be found. Absent outside a workspace. */
export interface DocumentLocation {
  workspacePath: string
  documentPath: string
}

export const documentLocation = Facet.define<DocumentLocation, DocumentLocation | null>({
  combine: (values) => values[0] ?? null,
})

const scheme = /^[a-z][a-z\d+.-]*:/i

/** The address an image a document embeds is drawn from: a web or data address
    as it is, a file inside the workspace through the app's image handler, and
    nothing for a file outside it or any other scheme. */
export function imageSource(src: string, location: DocumentLocation | null): string | null {
  const target = src.trim().replace(/^<(.*)>$/, "$1")
  if (/^(?:https?:|data:image\/)/i.test(target)) return target
  if (scheme.test(target) || target.startsWith("//") || !location) return null
  const inside = relativePathSegments(location.workspacePath, location.documentPath)
  if (!inside?.length) return null
  let path: string
  try {
    path = decodeURIComponent(target.split(/[?#]/, 1)[0])
  } catch {
    return null
  }
  const resolved = path.startsWith("/") ? [] : inside.slice(0, -1)
  for (const part of path.split("/")) {
    if (!part || part === ".") continue
    if (part === "..") {
      if (!resolved.length) return null
      resolved.pop()
    } else {
      resolved.push(part)
    }
  }
  if (!resolved.length) return null
  return `/workspace-image/${resolved.map(encodeURIComponent).join("/")}`
}
