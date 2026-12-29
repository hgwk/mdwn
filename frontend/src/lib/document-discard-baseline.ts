import { remapPath } from "@/lib/remap-path"

export interface PersistedDocument {
  path: string
  content: string
  version: string
  identity?: string
}
/** What MDWN itself has written to a document since it was opened: how often,
    and the version it left there last. */
export interface LocalWrites { count: number; version: string }
export interface PathRemap { oldPath: string; newPath: string; isDir: boolean }
export interface DiscardBaseline extends PersistedDocument {
  localWrites: number
  remapIndex: number
  sessionId: number
}

export function noteLocalWrite(localWrites: Map<string, LocalWrites>, path: string, version: string) {
  localWrites.set(path, { count: (localWrites.get(path)?.count ?? 0) + 1, version })
}

export function captureDiscardBaselines(
  paths: string[],
  persisted: Map<string, PersistedDocument>,
  localWrites: Map<string, LocalWrites>,
  sessionIds: Map<string, number>,
  remapIndex: number,
): (DiscardBaseline | undefined)[] {
  return paths.map((path) => {
    const document = persisted.get(path)
    const sessionId = sessionIds.get(path)
    return document && sessionId ? {
      ...document, sessionId, remapIndex, localWrites: localWrites.get(path)?.count ?? 0,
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
