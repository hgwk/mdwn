// @vitest-environment jsdom
import { act } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { bindings, resetBindings } from "./use-workspace.test-support"
import { disk, open, wait, writes } from "./fake-disk.test-support"

const path = "/w/a.md"
const original = "one\n\ntwo\n\nthree\n\nfour\n"
const mine = "MINE\n\ntwo\n\nthree\n\nfour\n"
const theirs = "one\n\ntwo\n\nTHEIRS\n\nfour\n"
const both = "MINE\n\ntwo\n\nTHEIRS\n\nfour\n"

beforeEach(() => { vi.useFakeTimers(); resetBindings() })
afterEach(() => { vi.useRealTimers(); document.body.replaceChildren() })

async function start() {
  const view = await open({ [path]: original }, path)
  const settle = async (ms = 0) => {
    await wait(ms)
    await act(async () => { await vi.dynamicImportSettled() })
    await wait(0)
  }
  return {
    view, settle,
    agent: (content: string) => { disk[path] = { ...disk[path], content } },
    type: async (content: string) => { await act(async () => { view.result.current.updateDocument(path, content) }) },
    note: () => view.result.current.documents.find((item) => item.path === path)!,
    issue: () => view.result.current.saveIssue,
  }
}

describe("an edit and an agent's change in different places", () => {
  it("are both kept without a question", async () => {
    const { settle, agent, type, note, issue } = await start()
    await type(mine)
    agent(theirs)
    await settle(1250)
    expect(note()).toMatchObject({ content: both, dirty: true })
    expect(issue()).toBeNull()
    expect(disk[path].content).toBe(theirs)
    await settle(1250)
    expect(note()).toMatchObject({ content: both, dirty: false })
    expect(disk[path].content).toBe(both)
  })

  it("are kept when the file was replaced, as an agent's save does", async () => {
    const { settle, type, note, issue } = await start()
    await type(mine)
    disk[path] = { content: theirs, identity: "another" }
    await settle(1250)
    await settle(1250)
    expect([note().content, disk[path].content, issue()]).toEqual([both, both, null])
  })

  it("keep what is typed while the file is being read", async () => {
    const { settle, agent, type, note } = await start()
    await type(mine)
    agent(theirs)
    const read = bindings.ReadDocument.getMockImplementation()!
    bindings.ReadDocument.mockImplementationOnce(async (asked: string) => {
      const answer = await read(asked)
      await type(mine.replace("MINE", "MINE, more"))
      return answer
    })
    await settle(1250)
    await settle(1250)
    expect(note().content).toBe(both.replace("MINE", "MINE, more"))
    expect(disk[path].content).toBe(note().content)
  })

  it("are weighed again when the file changes once more before the save", async () => {
    const { settle, agent, type, note, issue } = await start()
    await type(mine)
    agent(theirs)
    await settle(1250)
    agent(theirs.replace("two", "TWO"))
    await settle(1250)
    await settle(1250)
    expect(note().content).toBe(both.replace("two", "TWO"))
    expect([disk[path].content, issue()]).toEqual([note().content, null])
  })

  it("are asked about when the file changes at every save", async () => {
    const { view, settle, agent, type, issue } = await start()
    await type(mine)
    let turn = 0
    const save = bindings.SaveDocument.getMockImplementation()!
    bindings.SaveDocument.mockImplementation(async (...asked: unknown[]) => {
      agent(theirs.replace("THEIRS", `THEIRS ${++turn}`))
      return save(...asked)
    })
    await act(async () => { void view.result.current.saveDocument(path) })
    await settle(1250)
    await settle(1250)
    expect(turn).toBe(4)
    expect(issue()?.kind).toBe("conflict")
    expect(writes).toEqual([])
  })
})

describe("it is still asked about", () => {
  const asks = async (content: string, before: (view: Awaited<ReturnType<typeof start>>) => void = () => {}, edit = mine) => {
    const view = await start()
    await view.type(edit)
    before(view)
    view.agent(content)
    await view.settle(1250)
    expect(view.issue()?.kind).toBe("conflict")
    expect(view.note()).toMatchObject({ content: edit, dirty: true })
    expect(disk[path].content).toBe(content)
  }

  it("when the two meet", () => asks("THEIRS\n\ntwo\n\nthree\n\nfour\n"))
  it("when the file is still being written", () => asks("one\n\ntwo\n\nTHE"))
  it("when the file was emptied", () => asks(""))
  it("when another text was put in its place", () => asks("1\n\n2\n\n3\n\nfour\n", () => {}, "one\n\ntwo\n\nthree\n\nfour\n\nMINE\n"))
  it("when the file was gone and is back", async () => {
    const { view, settle, type, issue } = await start()
    delete disk[path]
    await type(mine)
    await settle(1250)
    expect(issue()?.kind).toBe("missing")
    disk[path] = { content: theirs, identity: "back" }
    await act(async () => { window.dispatchEvent(new Event("focus")) })
    await settle(1250)
    expect(issue()?.kind).toBe("conflict")
    expect(view.result.current.documents[0].content).toBe(mine)
  })
  it.each(["alertdialog"])("while an %s is open", (role) => asks(theirs, () => {
    document.body.appendChild(document.createElement("div")).setAttribute("role", role)
  }))
  it("while two documents are compared", () => asks(theirs, () => {
    document.body.appendChild(document.createElement("div")).className = "mdwn-comparison"
  }))
  it("when the file cannot be written to", async () => {
    await asks(theirs, () => {
      const now = bindings.ReadDocument.getMockImplementation()!
      bindings.ReadDocument.mockImplementation(async (asked: string) => ({ ...await now(asked), readOnly: true }))
    })
  })
})

describe("text the reader has saved", () => {
  it("is not taken out unasked by a program that writes back what it read before", async () => {
    const { settle, agent, type, note, issue } = await start()
    await type(mine)
    await settle(1250)
    await type(mine.replace("two", "two, mine"))
    agent(theirs)
    await settle(1250)
    expect(note().content).toBe(mine.replace("two", "two, mine"))
    expect(issue()?.kind).toBe("conflict")
  })

  it("is still told from the rest once a change has been taken beside it", async () => {
    const { settle, agent, type, issue } = await start()
    await type(mine)
    await settle(1250)
    await type(mine.replace("two", "two, mine"))
    agent(both)
    await settle(1250)
    await settle(1250)
    expect(disk[path].content).toBe(both.replace("two", "two, mine"))
    await type(both.replace("two", "two, mine and more"))
    agent(`# New\n\n${theirs}`)
    await settle(1250)
    expect(issue()?.kind).toBe("conflict")
  })
})

it("waits for a file that is still changing", async () => {
  const { settle, agent, type, note, issue } = await start()
  await type(mine)
  agent(theirs.replace("one\n", "one\n\nhalf\n"))
  await wait(1000)
  agent(theirs)
  await settle(250)
  expect(note().content).toBe(mine)
  expect(issue()).toBeNull()
  await settle(1250)
  await settle(1250)
  expect(disk[path].content).toBe(both)
})

it("asks in the end about a file that never keeps still", async () => {
  const { settle, agent, type, issue } = await start()
  await type(mine)
  let line = 0
  const writing = setInterval(() => agent(`${theirs}log ${++line}\n`), 100)
  for (let turn = 0; turn < 6; turn += 1) await settle(1250)
  clearInterval(writing)
  expect(issue()?.kind).toBe("conflict")
  expect(writes).toEqual([])
})

it("does not ask which version to keep when both are the same", async () => {
  const { settle, type, note, issue } = await start()
  await type(mine)
  // A save the backend wrote and could not then check, or another's of the same text.
  disk[path] = { content: mine, identity: "another" }
  await settle(1250)
  expect(note()).toMatchObject({ content: mine, dirty: false, identity: "another" })
  expect([issue(), writes]).toEqual([null, []])
})

it("does not ask about a new file with the text the edit began from", async () => {
  const { settle, type, issue } = await start()
  await type(mine)
  disk[path] = { content: original, identity: "another" }
  await settle(1250)
  await settle(1250)
  expect([issue(), disk[path].content]).toEqual([null, mine])
})

it("waits for a dialog that is about something else", async () => {
  const { settle, agent, type, issue } = await start()
  await type(mine)
  const quickOpen = document.body.appendChild(document.createElement("div"))
  quickOpen.setAttribute("role", "dialog")
  agent(theirs)
  await settle(5000)
  expect([issue(), disk[path].content]).toEqual([null, theirs])
  quickOpen.remove()
  await settle(1250)
  await settle(1250)
  expect(disk[path].content).toBe(both)
})
