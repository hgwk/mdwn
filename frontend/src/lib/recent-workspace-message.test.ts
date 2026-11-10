import { describe, expect, it } from "vitest"

import { mayComeBack, recentFailureMessage } from "@/lib/recent-workspace-message"

const gone = new Error('workspace folder is unavailable: "w"')

describe("the message for a remembered folder that will not open", () => {
  it("says in words that a folder was moved or deleted", () => {
    expect(recentFailureMessage(gone, "/Users/me/w"))
      .toBe("\u201Cw\u201D, the folder open last time, cannot be found. It may have been moved or deleted.")
  })

  it("names the drive for a folder on one", () => {
    expect(recentFailureMessage(gone, "/Volumes/backup/w")).toMatch(/drive that is not connected/)
  })

  it("passes any other failure through", () => {
    expect(recentFailureMessage(new Error("permission denied"), "/tmp/w")).toMatch(/permission denied/)
  })

  it.each([
    ["/Volumes/backup/notes", true], ["/media/me/usb", true], ["\\\\server\\share", true], ["D:\\notes", true],
    ["/Users/me/notes", false], ["C:\\Users\\me", false], ["/home/me/notes", false],
  ])("treats %s as able to come back: %s", (path, expected) => {
    expect(mayComeBack(path)).toBe(expected)
  })
})
