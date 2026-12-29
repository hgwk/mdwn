import { useState } from "react"

/** What a dialog is about, kept while it fades: the answer has already cleared
    it, and a question that lost its words on the way out read as another one. */
export function useLastShown<T>(value: T | null): T | null {
  const [last, setLast] = useState(value)
  if (value !== null && value !== last) setLast(value)
  return value ?? last
}
