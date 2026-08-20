import { useEffect, useRef, useState } from "react"

import { isMac } from "@/lib/platform"

export function useCommandGuide(onMac = isMac) {
  const [visible, setVisible] = useState(false)
  const timer = useRef<number | null>(null)

  useEffect(() => {
    const primaryModifier = onMac ? "Meta" : "Control"
    const modifierOnly = new Set(["Meta", "Control", "Shift", "Alt"])
    const clear = () => {
      if (timer.current !== null) window.clearTimeout(timer.current)
      timer.current = null
      setVisible(false)
    }
    const keydown = (event: KeyboardEvent) => {
      // Committing a shortcut ends the gesture. Waiting only for keyup or blur
      // leaves the guide on screen when neither arrives - Cmd+O opens a native
      // picker, and the webview does not reliably see the modifier released
      // behind it.
      if (event.key !== primaryModifier && !modifierOnly.has(event.key)) {
        clear()
        return
      }
      if (event.key !== primaryModifier) return
      if (event.repeat || timer.current !== null) return
      timer.current = window.setTimeout(() => setVisible(true), 350)
    }
    const keyup = (event: KeyboardEvent) => {
      if (event.key === primaryModifier) clear()
    }
    window.addEventListener("keydown", keydown)
    window.addEventListener("keyup", keyup)
    window.addEventListener("blur", clear)
    return () => {
      clear()
      window.removeEventListener("keydown", keydown)
      window.removeEventListener("keyup", keyup)
      window.removeEventListener("blur", clear)
    }
  }, [onMac])

  return visible
}
