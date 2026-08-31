import { expect, it } from "vitest"

import { isSameOrDescendant, relativePathSegments, remapPath } from "@/lib/remap-path"

/**
 * The same name, written two ways.
 *
 * macOS resolves both spellings to one file - HFS+ stored decomposed, APFS keeps
 * whatever it is given, and the lookup ignores the difference. The app compares
 * paths as strings, so it does not. Measured against a real folder: created
 * decomposed, the scan hands back the decomposed spelling and a stat through the
 * composed one finds it, which is the filesystem and the app disagreeing about
 * whether two paths are the same place.
 *
 * A reader reaches it without doing anything unusual. A Korean folder off an HFS+
 * drive is decomposed; a Korean name typed into the rename dialog is composed.
 * The installed app's stored favorites include one such folder.
 */
const word = "보도자료"
const nfc = word.normalize("NFC")
const nfd = word.normalize("NFD")

it("has two genuinely different strings to compare", () => {
  expect(nfc).not.toBe(nfd)
  expect(nfd.length).toBeGreaterThan(nfc.length)
})

/** A favorite is stored as a path relative to the workspace. Stored under one
    spelling and scanned under the other, the row is simply not found and the
    star disappears with nothing said. */
it("finds a folder inside the workspace under either spelling", () => {
  expect(relativePathSegments(`/w/${nfd}`, `/w/${nfc}/note.md`)).toEqual(["note.md"])
  expect(relativePathSegments(`/w/${nfc}`, `/w/${nfd}/note.md`)).toEqual(["note.md"])
})

/** This one guards the unsaved-changes prompt when a folder goes to Trash: it is
    how the app asks whether an open document lives inside the folder being
    thrown away. A false answer there discards an edit without asking. */
it("knows a document is inside the folder under either spelling", () => {
  expect(isSameOrDescendant(`/w/${nfc}/note.md`, `/w/${nfd}`)).toBe(true)
  expect(isSameOrDescendant(`/w/${nfd}/note.md`, `/w/${nfc}`)).toBe(true)
})

/** And a rename has to carry the open tabs and favorites with it. Left alone the
    remap returns its input, so they keep pointing at the old spelling. */
it("carries a path across a rename written the other way", () => {
  expect(remapPath(`/w/${nfd}/note.md`, `/w/${nfc}`, "/w/renamed", true)).toBe("/w/renamed/note.md")
  expect(remapPath(`/w/${nfc}`, `/w/${nfd}`, "/w/renamed", true)).toBe("/w/renamed")
})
