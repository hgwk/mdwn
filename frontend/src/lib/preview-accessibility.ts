/** Milkdown supplies the document semantics, while these two overflow/status
    affordances belong to the read-only surface that hosts it. */
export function annotatePreviewAccessibility(root: HTMLElement) {
  root.querySelectorAll<HTMLTableElement>("table").forEach((table) => {
    table.tabIndex = 0
    if (!table.getAttribute("aria-label")) {
      table.setAttribute("aria-label", "Markdown table. Use arrow keys to scroll horizontally.")
    }
  })

  root.querySelectorAll<HTMLElement>('li[data-item-type="task"]').forEach((item) => {
    const state = item.dataset.checked === "true" ? "Completed task" : "Incomplete task"
    const text = item.textContent?.trim()
    item.setAttribute("aria-label", text ? `${state}: ${text}` : state)
  })
}
