import { useEffect, useRef, useState } from "react"

export function useCommandGuide() {
  const [visible, setVisible] = useState(false)
  const timer = useRef<number | null>(null)

  useEffect(() => {
    const clear = () => {
      if (timer.current !== null) window.clearTimeout(timer.current)
      timer.current = null
      setVisible(false)
    }
    const keydown = (event: KeyboardEvent) => {
      if (event.key !== "Meta" || event.repeat || timer.current !== null) return
      timer.current = window.setTimeout(() => setVisible(true), 350)
    }
    const keyup = (event: KeyboardEvent) => {
      if (event.key === "Meta") clear()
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
  }, [])

  return visible
}
