import { useEffect, useRef, type MutableRefObject } from "react"

import { ReadDocument } from "../../wailsjs/go/main/App"
import { EventsOn } from "../../wailsjs/runtime/runtime"
import type { PersistedDocument } from "@/lib/document-discard-baseline"
import type { DocumentSaveIssue } from "@/lib/document-save-issue"

interface ConflictOnDiskOptions {
  issues: MutableRefObject<Map<string, DocumentSaveIssue>>
  busyIssuePaths: ReadonlySet<string>
  publishConflict: (issue: DocumentSaveIssue, disk: PersistedDocument) => void
}

/**
 * Keeps a question about a file by that file: a program that goes on writing
 * would leave it saying what was there when it was first asked. Answered in
 * between, it is asked again, as the save finds another version.
 */
export function useConflictOnDisk(options: ConflictOnDiskOptions) {
  const latest = useRef(options)
  latest.current = options
  useEffect(() => {
    let looking = false, again = false, stopped = false
    const look = async (): Promise<void> => {
      if (looking) {
        again = true
        return
      }
      looking = true
      for (const issue of [...latest.current.issues.current.values()]) {
        if (issue.kind !== "conflict" || !issue.diskVersion) continue
        // Gone or unreadable: the listing of the folder settles that.
        const disk = await ReadDocument(issue.path).catch(() => null)
        const { issues, busyIssuePaths, publishConflict } = latest.current
        // Typed into, answered or closed while the file was being read.
        if (stopped || !disk || issues.current.get(issue.path) !== issue || busyIssuePaths.has(issue.path)) continue
        if (disk.version !== issue.diskVersion || disk.identity !== issue.diskIdentity) publishConflict(issue, disk)
      }
      looking = false
      if (again && !stopped) {
        again = false
        await look()
      }
    }
    const onChange = () => void look()
    const stopListening = EventsOn("mdwn:disk-changed", onChange)
    window.addEventListener("focus", onChange)
    return () => {
      stopped = true
      stopListening()
      window.removeEventListener("focus", onChange)
    }
  }, [])
}
