import { EditorState } from "@codemirror/state"
import { expect, it } from "vitest"

import { disclosureField, disclosures } from "@/editor/details-fold"
import { keepDocumentState, stateForDocument } from "@/editor/kept-state"
import { linkReferences } from "@/editor/link-references"

const text = "[a]: https://example.com\n\n<details>\n<summary>S</summary>\n\nhidden\n\n</details>\n"

it("reads nothing again of a document whose tab comes back unchanged", () => {
  const extensions = [disclosureField, linkReferences]
  const before = EditorState.create({ doc: text, extensions })
  expect(disclosures(before)).toHaveLength(1)
  keepDocumentState(1, before)
  const { restored, state } = stateForDocument(1, text, extensions)
  expect(restored).toBe(true)
  expect(disclosures(state)).toBe(disclosures(before))
  expect(state.field(linkReferences)).toBe(before.field(linkReferences))
})
