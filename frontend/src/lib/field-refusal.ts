/**
 * A refused field has to say it was refused, and the reason has to be reachable
 * from it. The live region announces once; a reader who moves away and comes back
 * to the field, or who missed the announcement, otherwise has no way to read the
 * refusal again. The inline rename in the tree already did both, and the dialogs
 * did neither, so this is the one place that decides it.
 */
export function refusedField(refusal: string | null, reasonId: string) {
  if (!refusal) return {}
  return { "aria-invalid": true as const, "aria-describedby": reasonId }
}
