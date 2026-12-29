import { expect, it } from "vitest"

import { displayErrorMessage } from "@/lib/go-error-message"

it.each([
  ['workspace folder is unavailable: "notes"', /^"notes" cannot be found\. It may have been moved/],
  ['workspace folder is unavailable: "notes": permission denied', /not allowed to read "notes"\. .*System Settings/],
  ['workspace folder is missing: "a.md" is not a folder', /^"a\.md" is not a folder\.$/],
  ['workspace folder was replaced: "notes"', /another has taken its place\. Open it again/],
  ['workspace changed before it could be opened: "notes"', /Open it again\.$/],
])("says what is wrong with a folder and what to do: %s", (message, said) => {
  expect(displayErrorMessage(new Error(message))).toMatch(said)
})

it("leaves every other message, and a cause it does not know, as it was", () => {
  for (const message of ["choose a name", 'workspace folder is unavailable: "w": input/output error', "workspace folder is unavailable"]) {
    expect(displayErrorMessage(new Error(message))).toBe(message)
  }
})
