/** The open document a step away from the active one, wrapping at the ends,
    as Cmd+Shift+] and Cmd+Shift+[ move through tabs in a browser. */
export function neighbourTab(documents: readonly { path: string }[], activePath: string | null, step: 1 | -1): string | null {
  if (!documents.length) return null
  const here = documents.findIndex((document) => document.path === activePath)
  if (here < 0) return documents[0].path
  return documents[(here + step + documents.length) % documents.length].path
}
