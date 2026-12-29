import { useCallback, useState } from "react"

import type { TreeOrder } from "@/lib/tree-order"

const storageKey = "mdwn.tree-order"

/** How the documents in the sidebar are ordered, kept between launches. */
export function useTreeOrder() {
  const [order, setOrder] = useState<TreeOrder>(() => localStorage.getItem(storageKey) === "modified" ? "modified" : "name")
  const toggle = useCallback(() => setOrder((current) => {
    const next = current === "name" ? "modified" : "name"
    localStorage.setItem(storageKey, next)
    return next
  }), [])
  return { order, toggle }
}
