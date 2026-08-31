import { useEffect, useState } from "react"

/** How much room across there is to lay out in.
 *
 *  The panes remember their widths and are drawn to fit what is actually here -
 *  see lib/fit-panes - so this has to follow the window rather than be read once.
 *  A reader who drags the window narrower is the same case as one who opens MDWN
 *  on a smaller screen than the one the widths were set on. */
export function useWindowWidth(): number {
  const [width, setWidth] = useState(() => window.innerWidth)
  useEffect(() => {
    const measure = () => setWidth(window.innerWidth)
    measure()
    window.addEventListener("resize", measure)
    return () => window.removeEventListener("resize", measure)
  }, [])
  return width
}
