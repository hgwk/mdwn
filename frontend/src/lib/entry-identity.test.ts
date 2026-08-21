import { describe, expect, it } from "vitest"

import { requireEntryIdentity } from "@/lib/entry-identity"

describe("requireEntryIdentity", () => {
  it("returns a captured opaque identity", () => {
    expect(requireEntryIdentity(" entry-id ", "Rename")).toBe("entry-id")
  })

  it.each([undefined, null, "", "   "])("fails closed for %s", (identity) => {
    expect(() => requireEntryIdentity(identity, "Rename")).toThrow(/could not be verified/i)
  })
})
