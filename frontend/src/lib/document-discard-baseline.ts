import { remapPath } from "@/lib/remap-path"

export interface PersistedDocument {
  path: string
  content: string
  version: string
  identity?: string
}
export interface PathRemap { oldPath: string; newPath: string; isDir: boolean }
export interface DiscardBaseline extends PersistedDocument {
  localWrites: number
  remapIndex: number
  sessionId: number
}

export function captureDiscardBaselines(
  paths: string[],
  persisted: Map<string, PersistedDocument>,
  localWrites: Map<string, number>,
  sessionIds: Map<string, number>,
  remapIndex: number,
): (DiscardBaseline | undefined)[] {
  return paths.map((path) => {
    const document = persisted.get(path)
    const sessionId = sessionIds.get(path)
    return document && sessionId ? {
      ...document, sessionId, remapIndex, localWrites: localWrites.get(path) ?? 0,
    } : undefined
  })
}

export function remapDiscardBaselines(
  baseline: (DiscardBaseline | undefined)[],
  changes: PathRemap[],
): (DiscardBaseline | undefined)[] {
  return baseline.map((document) => document && ({
    ...document,
    path: changes.slice(document.remapIndex).reduce(
      (path, change) => remapPath(path, change.oldPath, change.newPath, change.isDir),
      document.path,
    ),
  }))
}
