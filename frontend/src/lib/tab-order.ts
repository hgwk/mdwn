/** The tabs with one moved to a slot: the gap before the tab at that index, as
    the strip stands before the move, or the end. The same array when nothing
    moves. */
export function moveTab<T extends { path: string }>(tabs: T[], path: string, slot: number): T[] {
  const from = tabs.findIndex((tab) => tab.path === path)
  if (from < 0 || slot === from || slot === from + 1) return tabs
  const rest = tabs.filter((tab) => tab.path !== path)
  const to = slot > from ? slot - 1 : slot
  return [...rest.slice(0, to), tabs[from], ...rest.slice(to)]
}
