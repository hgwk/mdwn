import { useEffect, useRef } from "react"

import { ComparedFiles } from "../../wailsjs/go/main/App"
import { DOCUMENT_CHECK_MS, LARGE_DOCUMENT_CHARACTERS } from "@/hooks/use-disk-changes"

interface ComparedFile { path: string; content: string; gone?: boolean }
interface Pair { left: ComparedFile; right: ComparedFile }

/**
 * Keeps two files the mdwn command put side by side as they are on disk.
 *
 * On a timer, since they can be anywhere and only the open folder is watched.
 * One that is gone is said to be, and stays as it was last seen; so does one
 * that cannot be read just now.
 */
export function useComparedFiles(pair: Pair | null, onChanged: (before: Pair, sides: Pair) => void) {
  const latest = useRef({ pair, onChanged })
  latest.current = { pair, onChanged }
  const comparing = pair !== null

  useEffect(() => {
    if (!comparing) return
    let reading = false
    const check = async (asked: boolean) => {
      const before = latest.current.pair
      if (reading || !before || document.visibilityState === "hidden") return
      if (!asked && before.left.content.length + before.right.content.length > LARGE_DOCUMENT_CHARACTERS) return
      reading = true
      try {
        const texts = await ComparedFiles()
        const now = (side: ComparedFile) => {
          const read = texts.find((text) => text.path === side.path)
          if (!read || (read.gone ? side.gone : !side.gone && read.content === side.content)) return side
          return read.gone ? { ...side, gone: true } : { path: side.path, content: read.content }
        }
        const sides = { left: now(before.left), right: now(before.right) }
        if (sides.left !== before.left || sides.right !== before.right) latest.current.onChanged(before, sides)
      } catch {
        // Asked again on the next turn.
      } finally {
        reading = false
      }
    }
    const onFocus = () => void check(true)
    const timer = window.setInterval(() => void check(false), DOCUMENT_CHECK_MS)
    window.addEventListener("focus", onFocus)
    return () => {
      window.clearInterval(timer)
      window.removeEventListener("focus", onFocus)
    }
  }, [comparing])
}
