// @vitest-environment jsdom
import { act, cleanup } from "@testing-library/react"
import { afterEach, beforeEach, expect, it, vi } from "vitest"

import { disk, look, moveOnDisk, open, wait } from "./fake-disk.test-support"
import { bindings, resetBindings } from "./use-workspace.test-support"

const path = "/w/a.md"
const before = "# Plan\n\nfirst\n\nsecond\n\nlast\n"
beforeEach(() => { vi.useFakeTimers(); resetBindings() })
afterEach(() => { cleanup(); vi.useRealTimers() })

it.each(["", "# Pl", "# Plan\n\n", "# Plan\n\nnew\n\n"])("keeps the document while its file holds only %j", async (part) => {
  const { result } = await open({ [path]: before }, path)
  disk[path].content = part
  await look()
  expect(result.current.documents[0].content).toBe(before)

  disk[path].content = before.replace("first", "new\n\nfirst")
  await look()
  expect(result.current.documents[0].content).toBe(disk[path].content)
})

it.each(["", "# Pl", "# Plan\n\n"])("asks before writing over a file that holds only %j", async (part) => {
  const { result } = await open({ [path]: before }, path)
  disk[path].content = part
  await look()
  act(() => result.current.updateDocument(path, before.replace("first", "first, mine")))
  await wait(1700)
  expect(disk[path].content).toBe(part)
  expect(result.current.saveIssue?.kind).toBe("conflict")
})

it.each(["# Pl", "# Plan\n\nfir"])("shows the rest at once of a file opened when it held only %j", async (part) => {
  const { result } = await open({ [path]: part }, path)
  disk[path].content = before
  await look()
  expect(result.current.documents[0].content).toBe(before)
  act(() => result.current.updateDocument(path, before.replace("first", "first, mine")))
  await wait(1700)
  expect(disk[path].content).toBe(before.replace("first", "first, mine"))
})

it("shows a shorter text once it has stayed, and saves on it", async () => {
  const { result } = await open({ [path]: before }, path)
  disk[path].content = "# Plan\n\nfirst\n"
  await look()
  await wait(4000)
  expect(result.current.documents[0].content).toBe("# Plan\n\nfirst\n")
  act(() => result.current.updateDocument(path, "# Plan\n\nfirst, mine\n"))
  await wait(1700)
  expect(disk[path].content).toBe("# Plan\n\nfirst, mine\n")
})

it.each(["", "# Plan\n\nfir"])("asks however long a file has held only %j", async (part) => {
  const { result } = await open({ [path]: before }, path)
  disk[path].content = part
  await look()
  await wait(120_000)
  expect(result.current.documents[0].content).toBe(part)
  act(() => result.current.updateDocument(path, `${part}mine`))
  await wait(1700)
  expect(disk[path].content).toBe(part)
  expect(result.current.saveIssue?.kind).toBe("conflict")
})

it("asks however long the reader's own last lines have been gone", async () => {
  const { result } = await open({ [path]: before }, path)
  act(() => result.current.updateDocument(path, `${before}\nmine\n`))
  await wait(900)
  disk[path].content = "# Plan\n\nfirst\n"
  await look()
  await wait(120_000)
  expect(result.current.documents[0].content).toBe("# Plan\n\nfirst\n")
  act(() => result.current.updateDocument(path, "# Plan\n\nfirst, more\n"))
  await wait(1700)
  expect(disk[path].content).toBe("# Plan\n\nfirst\n")
  expect(result.current.saveIssue?.kind).toBe("conflict")
})

it.each([["", "# Plan\n\nfir"], ["# Pl", "# Plan\n\nfir"], ["", "# Pl"]])(
  "asks before writing over a file still being written: %j then %j", async (one, two) => {
    const { result } = await open({ [path]: before }, path)
    disk[path].content = one
    await look(); await wait(3000)
    disk[path].content = two
    await look(); await wait(3000)
    expect(result.current.documents[0].content).toBe(two)
    act(() => result.current.updateDocument(path, `${two} mine`))
    await wait(1700)
    expect(disk[path].content).toBe(two)
    expect(result.current.saveIssue?.kind).toBe("conflict")
  })

it("follows a file that moved after its end was gone", async () => {
  const { result } = await open({ [path]: before }, path)
  disk[path].content = "# Plan\n\nfir"
  await look(); await wait(3000)
  moveOnDisk(path, "/w/b.md")
  await look()
  expect(result.current.documents[0].path).toBe("/w/b.md")
})

const externally = () => {
  bindings.OpenFile.mockImplementation(async () => ({ documentIdentity: disk[path].identity, workspaceIdentity: "root" }))
  bindings.ReadExternalFile.mockImplementation((asked: string) => bindings.ReadDocument(asked))
}
it("keeps the text when the file is opened from outside while it holds only a part", async () => {
  const { result } = await open({ [path]: before }, path)
  externally()
  disk[path].content = ""
  await act(async () => { await result.current.openFile(path) })
  expect(result.current.documents[0].content).toBe(before)
})
it("asks before writing over that part", async () => {
  const { result } = await open({ [path]: before }, path)
  externally()
  disk[path].content = "# Plan\n\nfir"
  await act(async () => { await result.current.openFile(path) })
  act(() => result.current.updateDocument(path, `${result.current.documents[0].content} mine`))
  await wait(1700)
  expect(disk[path].content).toBe("# Plan\n\nfir")
})

it("waits again the next time a file is emptied", async () => {
  const { result } = await open({ [path]: before }, path)
  disk[path].content = ""
  await look()
  act(() => result.current.updateDocument(path, before.replace("first", "first, mine")))
  disk[path].content = before
  await wait(3000)
  expect(disk[path].content).toContain("first, mine")
  await wait(60_000)
  disk[path].content = ""
  await look()
  expect(result.current.documents[0].content).toContain("first, mine")
})

it("shows a long document's shorter text without the reader leaving the window", async () => {
  const long = "a line of text\n".repeat(150_000)
  const { result } = await open({ [path]: long }, path)
  disk[path].content = long.slice(0, 1_500_000)
  await look(); await wait(60_000)
  expect(result.current.documents[0].content.length).toBe(1_500_000)
})

it("holds every piece of a file written slowly against the text it had before", async () => {
  const { result } = await open({ [path]: before }, path)
  for (const piece of ["", "# Plan\n", "# Plan\n\nfirst\n", "# Plan\n\nfirst\n\nsecond\n"]) {
    disk[path].content = piece
    await look()
    await wait(3000)
    expect(result.current.documents[0].content).toBe(piece)
  }
  act(() => result.current.updateDocument(path, "# Plan\n\nfirst, mine\n\nsecond\n"))
  await wait(2000)
  expect(disk[path].content).toBe("# Plan\n\nfirst\n\nsecond\n")
  expect(result.current.saveIssue?.kind).toBe("conflict")
})

it("saves without a question once the whole text is there", async () => {
  const { result } = await open({ [path]: before }, path)
  for (const piece of ["", "# Plan\n\nfir", `# Plan\n\nnew\n\n${before.slice(8)}`]) {
    disk[path].content = piece
    await look()
    await wait(3000)
  }
  const whole = disk[path].content
  act(() => result.current.updateDocument(path, whole.replace("second", "second, mine")))
  await wait(1000)
  expect(disk[path].content).toBe(whole.replace("second", "second, mine"))
})

it("takes the rest in beside an edit made to a piece", async () => {
  const { result } = await open({ [path]: before }, path)
  disk[path].content = "# Plan\n\nfirst\n\nsec"
  await look()
  await wait(3000)
  act(() => result.current.updateDocument(path, "# Plan, mine\n\nfirst\n\nsec"))
  disk[path].content = before
  await wait(1500)
  await act(async () => { await vi.dynamicImportSettled() })
  await wait(1500)
  expect(disk[path].content).toBe(before.replace("# Plan", "# Plan, mine"))
})

it("asks when the whole text comes back without what the reader had saved, beside a new edit", async () => {
  const { result } = await open({ [path]: before }, path)
  act(() => result.current.updateDocument(path, before.replace("second", "second\n\nmine")))
  await wait(1700)
  disk[path].content = "# Plan\n\nfirst\n"
  await look()
  await wait(3000)
  act(() => result.current.updateDocument(path, "# Plan!\n\nfirst\n"))
  disk[path].content = before
  await wait(4000)
  expect(disk[path].content).toBe(before)
  expect(result.current.saveIssue?.kind).toBe("conflict")
})

it("does not take the lines that were missing for the reader's once they are back", async () => {
  const { result } = await open({ [path]: before }, path)
  const mine = before.replace("second", "second\n\nmine")
  act(() => result.current.updateDocument(path, mine))
  await wait(1700)
  for (const piece of ["# Plan\n\nfirst\n", mine]) {
    disk[path].content = piece
    await look()
    await wait(3000)
  }
  act(() => result.current.updateDocument(path, mine.replace("# Plan", "# Plan!")))
  disk[path].content = mine.replace("second", "theirs")
  await wait(2500)
  await act(async () => { await vi.dynamicImportSettled() })
  await wait(2500)
  expect(result.current.saveIssue).toBeNull()
  expect(disk[path].content).toBe(mine.replace("# Plan", "# Plan!").replace("second", "theirs"))
})

it.each(["# Plan\n\nfir", ""])("still asks once a letter typed on %j has been taken back", async (part) => {
  const { result } = await open({ [path]: before }, path)
  disk[path].content = part
  await look(); await wait(3000)
  act(() => result.current.updateDocument(path, `${part}x`))
  act(() => result.current.updateDocument(path, part))
  await wait(1700)
  expect(result.current.documents[0].dirty).toBe(false)
  act(() => result.current.updateDocument(path, `${part} mine`))
  await wait(1700)
  expect(disk[path].content).toBe(part)
  expect(result.current.saveIssue?.kind).toBe("conflict")
})

it("still asks when a letter was taken back with the question already up", async () => {
  const { result } = await open({ [path]: before }, path)
  const part = disk[path].content = "# Plan\n\nfir"
  await look(); await wait(3000)
  for (const text of [`${part}x`, part, `${part} mine`]) {
    act(() => result.current.updateDocument(path, text))
    await wait(1700)
  }
  expect(disk[path].content).toBe(part)
  expect(result.current.saveIssue?.kind).toBe("conflict")
})

it("still asks when the reader typed the very words the program wrote next", async () => {
  const { result } = await open({ [path]: before }, path)
  disk[path].content = "# Plan\n\nfir"
  await look(); await wait(3000)
  const next = disk[path].content = "# Plan\n\nfirst"
  act(() => result.current.updateDocument(path, next))
  await wait(1700)
  act(() => result.current.updateDocument(path, `${next}, mine`))
  await wait(1700)
  expect(disk[path].content).toBe(next)
  expect(result.current.saveIssue?.kind).toBe("conflict")
})

it("asks no more when what the reader typed is the whole text, back on disk", async () => {
  const { result } = await open({ [path]: before }, path)
  disk[path].content = "# Plan\n\nfir"
  await look(); await wait(3000)
  disk[path].content = before
  act(() => result.current.updateDocument(path, before))
  await wait(1700)
  act(() => result.current.updateDocument(path, `${before}mine\n`))
  await wait(1700)
  expect(result.current.saveIssue).toBeNull()
  expect(disk[path].content).toBe(`${before}mine\n`)
})
