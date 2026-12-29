interface ReferenceActions {
  copy: (path: string) => void
  send: (path: string) => void
}

const nothing: ReferenceActions = { copy: () => {}, send: () => {} }
let actions = nothing

/** The app's way of doing them, which saves the document first. Registered
    rather than handed down through the header, the sidebar and every row, for
    the sake of two items in each menu. */
export function onReference(handlers: ReferenceActions) {
  actions = handlers
  return () => { actions = nothing }
}

/** Copies a reference an agent can read to a document or folder. */
export function copyReference(path: string) {
  actions.copy(path)
}

/** Asks which terminal pane, and types the reference there. */
export function sendReference(path: string) {
  actions.send(path)
}
