// @vitest-environment jsdom
import { act, cleanup } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { deliverTyping } from "@/lib/held-typing"
import { open } from "./fake-disk.test-support"
import { bindings, deferred, resetBindings } from "./use-workspace.test-support"

const [mine, theirs, third] = ["/w/a.md", "/w/b.md", "/w/c.md"]
let hours = 0
// Hours apart, or a key of one test would count in the next.
beforeEach(() => { vi.useFakeTimers({ now: (hours += 1) * 3_600_000 }); resetBindings() })
afterEach(() => { cleanup(); vi.useRealTimers(); document.body.replaceChildren() })

/** The reader writing in a.md, with c.md in a tab, as another program opens b.md. */
async function writing() {
  const { result } = await open({ [mine]: "a\n", [theirs]: "b\n", [third]: "c\n" }, third, mine)
  bindings.OpenFile.mockImplementation(async () => ({ documentIdentity: "", workspaceIdentity: "" }))
  bindings.ReadExternalFile.mockImplementation((path: string) => bindings.ReadDocument(path))
  const panel = document.body.appendChild(document.createElement("div"))
  panel.setAttribute("role", "tabpanel")
  const text = panel.appendChild(document.createElement("div"))
  text.className = "cm-content"
  const press = (event: Event = new KeyboardEvent("keydown", { key: "x", bubbles: true })) => { text.dispatchEvent(event) }
  const after = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms) })
  const program = async (path: string) => {
    let said: unknown
    await act(async () => { said = await result.current.openFile(path) })
    return said
  }
  return { now: () => result.current, press, after, program }
}

it("brings a document another program opened to the front once the reader pauses", async () => {
  const { now, press, after, program } = await writing()
  press()
  expect(await program(theirs)).toEqual({ path: theirs })
  expect(now().documents.map(({ path }) => path)).toContain(theirs)
  for (let key = 0; key < 20; key += 1) {
    await after(700)
    press()
  }
  expect([now().activePath, now().openingPath, now().typingWaits]).toEqual([mine, theirs, false])
  await after(1000)
  expect([now().activePath, now().openingPath]).toEqual([theirs, null])
})

it("does so at once when nothing is being typed, or only a shortcut was", async () => {
  const { now, press, program } = await writing()
  press(new KeyboardEvent("keydown", { key: "s", metaKey: true, bubbles: true }))
  await program(theirs)
  expect(now().activePath).toBe(theirs)
})

it("takes a syllable being composed for typing", async () => {
  const { now, press, after, program } = await writing()
  press(new CompositionEvent("compositionupdate", { data: "한", bubbles: true }))
  await program(theirs)
  expect(now().activePath).toBe(mine)
  await after(1000)
  expect(now().activePath).toBe(theirs)
})

it("leaves it in its tab when the reader goes elsewhere first, and closes with it", async () => {
  const { now, press, after, program } = await writing()
  press()
  await program(theirs)
  act(() => now().activateDocument(third))
  await after(3000)
  expect([now().activePath, now().openingPath]).toEqual([third, null])

  await act(async () => { await now().closeDocument(theirs) })
  press()
  await program(theirs)
  await act(async () => { await now().closeDocument(theirs) })
  await after(3000)
  expect([now().activePath, now().openingPath]).toEqual([third, null])
})

it("has the last one asked for come", async () => {
  const { now, press, after, program } = await writing()
  press()
  await program(theirs)
  await program(third)
  await after(1000)
  expect(now().activePath).toBe(third)
})

it("does not take the place of one the reader is already writing for", async () => {
  const { now, press, after, program } = await writing()
  const read = bindings.ReadDocument.getMockImplementation()!
  await act(async () => { await now().closeDocument(third) })
  const slow = deferred<void>()
  bindings.ReadDocument.mockImplementation(async (path: string) => { if (path === third) await slow.promise; return read(path) })
  act(() => { void now().openDocument(third) })
  press()
  await program(theirs)
  expect([now().openingPath, now().typingWaits]).toEqual([third, true])
  await act(async () => { slow.resolve() })
  await after(3000)
  expect(now().activePath).toBe(third)
})

it("does not cut a syllable in two when the one the reader chose arrives", async () => {
  const { now, after } = await writing()
  const read = bindings.ReadDocument.getMockImplementation()!
  const slow = deferred<void>()
  bindings.ReadDocument.mockImplementation(async (path: string) => { if (path === theirs) await slow.promise; return read(path) })
  act(() => { void now().openDocument(theirs) })
  const field = document.body.appendChild(document.createElement("textarea"))
  const compose = (type: string) => field.dispatchEvent(new CompositionEvent(type, { bubbles: true }))
  compose("compositionstart")
  compose("compositionupdate")
  // WebKit tells of the key as well, after what it did to the syllable.
  field.dispatchEvent(new KeyboardEvent("keydown", { keyCode: 229, bubbles: true }))
  await act(async () => { slow.resolve() })
  await after(500)
  // The next one begins with the key that ends this one.
  compose("compositionend")
  compose("compositionstart")
  compose("compositionupdate")
  await after(900)
  expect([now().activePath, now().typingWaits]).toEqual([mine, true])
  await after(100)
  expect([now().activePath, now().typingWaits]).toEqual([theirs, false])
})

describe("a document in another folder, opened by a program", () => {
  const far = "/far/x.md"
  async function asked() {
    const all = await writing()
    bindings.ReadExternalFile.mockRejectedValue('"/far/x.md" is outside the active workspace')
    bindings.ActivateOpenedFile.mockResolvedValue({
      workspace: { path: "/far", name: "far", tree: [] },
      document: { path: far, name: "x.md", content: "far\n", version: "1", identity: "f", readOnly: false },
    })
    all.press()
    let said: unknown
    await act(async () => { void all.now().openFile(far).then((answer) => { said = answer }) })
    return { ...all, said: () => said }
  }

  it("waits for a pause before it takes the folder away, and says so meanwhile", async () => {
    const { now, press, after, said } = await asked()
    await after(700)
    press()
    await after(900)
    expect(bindings.ActivateOpenedFile).not.toHaveBeenCalled()
    expect([now().openingPath, now().typingWaits, said()]).toEqual([far, false, undefined])
    await after(100)
    expect(said()).toEqual({ path: far })
    expect([now().activePath, now().openingPath]).toEqual([far, null])
  })

  it("gives up on a reader who writes on for ten seconds, and tells whoever asked", async () => {
    const { now, press, after, said } = await asked()
    for (let key = 0; key < 20; key += 1) {
      await after(500)
      press()
    }
    expect(said()).toEqual({ failure: expect.stringContaining("is writing in MDWN") })
    await after(5000)
    expect(bindings.ActivateOpenedFile).not.toHaveBeenCalled()
    expect([now().activePath, now().openingPath, now().error]).toEqual([mine, null, null])
  })

  it("is not opened when the reader has gone to another document first", async () => {
    const { now, after, said } = await asked()
    act(() => now().activateDocument(third))
    await after(3000)
    expect(said()).toEqual({ failure: expect.stringContaining("something else was opened") })
    expect(bindings.ActivateOpenedFile).not.toHaveBeenCalled()
    expect(now().activePath).toBe(third)
  })

  it("holds up nothing else while it waits", async () => {
    const { now, press } = await asked()
    press()
    const ran = vi.fn(async () => {})
    await act(async () => { await now().runWorkspaceOperation(ran) })
    expect(ran).toHaveBeenCalled()
  })
})

it("says what becomes of the words typed for a document that could not be opened", async () => {
  const { now } = await writing()
  bindings.ReadDocument.mockRejectedValue("permission denied")
  deliverTyping("/w/locked.md", "가나 ab")
  await act(async () => { await now().openDocument("/w/locked.md") })
  expect(now().error).toBe("permission denied. The 5 characters you typed for it will go into it when it opens, and a recovery copy is offered when MDWN next starts.")
})

it("sends what is typed while a copy is being made to the copy, and to the document when it is not made", async () => {
  const { now } = await writing()
  const copying = deferred<unknown>()
  bindings.DuplicateDocument.mockReturnValue(copying.promise)
  let done!: Promise<void>
  await act(async () => { done = now().duplicateDocument(mine) })
  expect([now().openingPath, now().typingWaits]).toEqual([mine, true])
  const goesTo = now().typingGoesTo
  expect(goesTo()).toBe(mine)
  const copy = "/w/a copy.md"
  await act(async () => {
    copying.resolve({ applied: true, workspace: now().snapshot, document: { path: copy, name: "a copy.md", content: "a\n", version: "1", identity: "c", readOnly: false } })
    await done
  })
  expect(now().activePath).toBe(copy)
  expect(goesTo()).toBe(copy)
})
