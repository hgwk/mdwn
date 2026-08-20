/** A document is read from disk before its tab can be added, so the tab bar used
    to be ordered by whichever read finished first. Measured in the app: clicking
    alpha, beta, gamma, delta, epsilon produced the tabs

      epsilon, alpha, gamma, beta, delta      one run
      beta, epsilon, gamma, delta, alpha      the next

    - a different order each time, none of them the reader's. Small local files
    make the window narrow; a large document or a network volume widens it, and
    the sidebar can be walked with the keyboard, so a burst of opens is ordinary.

    The reads stay parallel. Each arriving document is placed against the sequence
    the reader actually clicked, so it lands in its own slot however late it is.
    A document opened another way is not in that sequence and is never moved by
    one that is: it is an anchor, not a competitor. */
export function insertInOpenOrder<T extends { path: string }>(
  current: readonly T[],
  incoming: T,
  clicked: readonly string[],
): T[] {
  const rank = clicked.indexOf(incoming.path)
  if (rank < 0) return [...current, incoming]

  const before = current.findIndex((open) => {
    const openRank = clicked.indexOf(open.path)
    return openRank > rank
  })
  if (before < 0) return [...current, incoming]
  return [...current.slice(0, before), incoming, ...current.slice(before)]
}
