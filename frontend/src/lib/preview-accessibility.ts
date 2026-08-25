/** The renderer supplies the document semantics; this is the one affordance that
    belongs to the read-only surface hosting it. A task item used to be labelled
    here too, because the renderer of the day marked its state with an attribute
    only a stylesheet could see - it is a real disabled checkbox now, which
    reports its own state, and labelling it again would say it twice. */
export function annotatePreviewAccessibility(root: HTMLElement) {
  root.querySelectorAll<HTMLTableElement>("table").forEach((table) => {
    table.tabIndex = 0
    if (!table.getAttribute("aria-label")) {
      table.setAttribute("aria-label", "Markdown table. Use arrow keys to scroll horizontally.")
    }
  })
}
