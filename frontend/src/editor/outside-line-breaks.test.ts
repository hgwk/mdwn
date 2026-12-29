import { EditorState } from "@codemirror/state"
import { expect, it } from "vitest"

import { documentText } from "@/editor/file-line-breaks"
import { takeOutsideText } from "@/editor/outside-changes"
import { lineSeparatorOf } from "@/lib/line-breaks"

/** What the editor holds once a change from outside has been taken into it. */
function taken(before: string, after: string) {
  const state = EditorState.create({ doc: before, extensions: EditorState.lineSeparator.of(lineSeparatorOf(after)) })
  return documentText(state.update(takeOutsideText(state, state.toText(after))).state)
}

it("takes a blank line with the line break it has on disk", () => {
  const after = "c1\r\nc2\r\nc4 changed\r\nadded\n\n\r\n"
  expect(taken("c1\r\nc2\r\nc4\r\n\r\n", after)).toBe(after)
})

it("takes every byte of a file of mixed line breaks", () => {
  let state = 17
  const random = (below: number) => (state = (state * 48271) % 2147483647) % below
  const line = () => ["", "", "a", "b", "a b", `c${random(5)}`][random(6)] + ["\n", "\r\n", "\r\n", "\r"][random(4)]
  for (let run = 0; run < 3000; run += 1) {
    const lines = Array.from({ length: 3 + random(8) }, line)
    const before = lines.join("")
    for (let edit = 0; edit <= random(3); edit += 1) lines.splice(random(lines.length + 1), random(3), ...Array.from({ length: random(3) }, line))
    const after = lines.join("")
    expect(taken(before, after), JSON.stringify([before, after])).toBe(after)
  }
})
