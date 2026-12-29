// @vitest-environment jsdom
import { EditorState } from "@codemirror/state"
import { EditorView } from "@codemirror/view"
import { afterEach, expect, it, vi } from "vitest"

/** Mermaid needs a real layout to draw, so it is stood in for: what matters
    here is which theme it is asked for, and when. */
const mermaid = vi.hoisted(() => {
  let theme = ""
  return {
    initialize: (config: { themeVariables: { darkMode: boolean } }) => { theme = config.themeVariables.darkMode ? "dark" : "light" },
    render: vi.fn(async (_id: string, code: string) => ({ svg: `<svg data-theme="${theme}">${code}</svg>` })),
  }
})
vi.mock("mermaid", () => ({ default: mermaid }))

import { diagramLook, thinOutDates } from "@/editor/mermaid-look"
import { liveDiagrams } from "@/editor/mermaid-blocks"

let view: EditorView | null = null
const root = document.documentElement
const theme = () => view!.contentDOM.querySelector("svg")?.getAttribute("data-theme")

afterEach(() => {
  view?.destroy()
  view = null
  root.className = ""
  mermaid.render.mockClear()
})

let written = 0
/** One of its own each time: a diagram drawn before is not drawn again. */
function show(code = `graph TD ${written += 1}`) {
  const doc = `\`\`\`mermaid\n${code}\n\`\`\`\n\nend`
  view = new EditorView({
    parent: document.body,
    state: EditorState.create({ doc, selection: { anchor: doc.length }, extensions: liveDiagrams }),
  })
}

it("draws a diagram again in the theme that was switched to", async () => {
  show()
  await vi.waitFor(() => expect(theme()).toBe("light"))

  root.classList.add("dark")
  await vi.waitFor(() => expect(theme()).toBe("dark"))

  root.classList.remove("dark")
  await vi.waitFor(() => expect(theme()).toBe("light"))
})

/** Going back to its text for the length of a render made the page jump. */
it("keeps the drawing in place until the new one is ready", async () => {
  show()
  await vi.waitFor(() => expect(theme()).toBe("light"))
  let finish = (_: { svg: string }) => {}
  mermaid.render.mockImplementationOnce(() => new Promise((resolve) => { finish = resolve }))

  root.classList.add("dark")
  await vi.waitFor(() => expect(mermaid.render).toHaveBeenCalledTimes(2))

  expect(theme()).toBe("light")
  finish({ svg: '<svg data-theme="dark"></svg>' })
  await vi.waitFor(() => expect(theme()).toBe("dark"))
})

it("does not draw again for a change that leaves the theme as it was", async () => {
  show()
  await vi.waitFor(() => expect(theme()).toBe("light"))

  root.classList.add("something-else")
  await new Promise((resolve) => setTimeout(resolve, 20))

  expect(mermaid.render).toHaveBeenCalledTimes(1)
})

it("draws again in the softer colours", async () => {
  show()
  await vi.waitFor(() => expect(theme()).toBe("light"))

  root.classList.add("comfort-soft")
  await vi.waitFor(() => expect(mermaid.render).toHaveBeenCalledTimes(2))
})

it("gives every branch and section a colour, which Mermaid would darken to black", () => {
  const { themeVariables } = diagramLook(document.body, 600, true)

  for (const name of ["cScale0", "cScale11", "cScaleLabel0", "git0", "git7", "gitBranchLabel0", "pie12"]) expect(themeVariables).toHaveProperty(name)
})

/** An agent writes a file a piece at a time, and stops in the middle of a diagram. */
it("keeps the drawing while the diagram is half written, and says what is wrong if it stays so", async () => {
  show()
  await vi.waitFor(() => expect(theme()).toBe("light"))
  vi.useFakeTimers()
  mermaid.render.mockRejectedValueOnce(new Error("Parse error"))

  view!.dispatch({ changes: { from: view!.state.doc.line(2).to, insert: "\n  A --" } })
  await vi.advanceTimersByTimeAsync(1000)
  expect(mermaid.render).toHaveBeenCalledTimes(2)
  expect(theme()).toBe("light")
  expect(view!.contentDOM.textContent).not.toContain("could not be drawn")

  await vi.advanceTimersByTimeAsync(1000)
  expect(view!.contentDOM.textContent).toContain("could not be drawn: Parse error")
  vi.useRealTimers()
})

/** Asking the system costs a layout, and typing asked for each letter. */
it("does not look the colours up again for a letter typed", async () => {
  show()
  await vi.waitFor(() => expect(theme()).toBe("light"))
  const asked = vi.fn(() => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {} }))
  vi.stubGlobal("matchMedia", asked)

  view!.dispatch({ changes: { from: view!.state.doc.length, insert: "a" } })
  vi.unstubAllGlobals()

  expect(asked).not.toHaveBeenCalled()
})

it("draws in the colours of now a document kept since the theme was another", async () => {
  show()
  await vi.waitFor(() => expect(theme()).toBe("light"))
  const { state } = view!
  view!.destroy()
  root.classList.add("dark")

  view = new EditorView({ parent: document.body, state })
  await vi.waitFor(() => expect(theme()).toBe("dark"))
})

it("leaves out the dates of a gantt chart that would be written over the last", () => {
  const frame = document.createElement("div")
  frame.innerHTML = `<svg><g class="grid">${[0, 40, 80, 120].map((x) => `<g class="tick"><text data-x="${x}">2026-12-01</text></g>`).join("")}</g></svg>`
  const dates = [...frame.querySelectorAll<SVGTextElement>("text")]
  for (const date of dates) date.getBoundingClientRect = () => ({ left: Number(date.dataset.x), right: Number(date.dataset.x) + 60 }) as DOMRect

  thinOutDates(frame)

  expect(dates.map((date) => date.style.visibility)).toEqual(["", "hidden", "", "hidden"])
})

/** Each took most of a frame, at every return to a tab and every scroll past one. */
it("shows a diagram it has drawn before at once, without drawing it again", async () => {
  show("graph TD again")
  await vi.waitFor(() => expect(theme()).toBe("light"))
  view!.destroy()

  show("graph TD again")
  expect(theme()).toBe("light")
  await new Promise((resolve) => setTimeout(resolve, 20))
  expect(mermaid.render).toHaveBeenCalledTimes(1)

  root.classList.add("dark")
  await vi.waitFor(() => expect(theme()).toBe("dark"))
  root.classList.remove("dark")
  await vi.waitFor(() => expect(theme()).toBe("light"))
  expect(mermaid.render).toHaveBeenCalledTimes(2)
})

/** An arrow's head is found by a name in the page, which has to be there for as long as the arrow. */
it("gives two of the same diagram names of their own", async () => {
  mermaid.render.mockImplementation(async (id: string) => ({ svg: `<svg id="${id}" data-theme="light"><g marker-end="url(#${id}_end)"></g></svg>` }))
  show("graph TD twice")
  await vi.waitFor(() => expect(theme()).toBe("light"))
  const first = view!
  show("graph TD twice")
  const svgs = [first, view!].map((each) => each.contentDOM.querySelector("svg")!)

  expect(svgs[0].id).not.toBe(svgs[1].id)
  expect(svgs[1].innerHTML).toContain(`url(#${svgs[1].id}_end)`)
  first.destroy()
})

/** It is drawn for the width of the pane, which can be another by then. */
it("draws a gantt chart for the pane as it is, over the one from before", async () => {
  show("gantt\n  a :2026-12-01, 1d")
  await vi.waitFor(() => expect(view!.contentDOM.querySelector("svg")).not.toBeNull())
  const before = mermaid.render.mock.calls.length
  view!.destroy()
  show("gantt\n  a :2026-12-01, 1d")
  expect(view!.contentDOM.querySelector("svg")).not.toBeNull()
  await vi.waitFor(() => expect(mermaid.render.mock.calls.length).toBe(before + 1))
})

/** Each took most of a frame, and was out of sight again before it was seen. */
it("draws one first met in a flick once the page is still, and not at all if it is gone by then", async () => {
  const text = Array.from({ length: 2 }, (_, index) => `\`\`\`mermaid\ngraph TD flick ${index}\n\`\`\`\n`).join("\n") + "\nend"
  view = new EditorView({ parent: document.body, state: EditorState.create({ doc: "end", extensions: liveDiagrams }) })
  vi.useFakeTimers()
  const scroll = () => { vi.advanceTimersByTime(16); view!.scrollDOM.scrollTop += 400; view!.scrollDOM.dispatchEvent(new Event("scroll")) }
  for (let step = 0; step < 3; step += 1) scroll()
  view.dispatch({ changes: { from: 0, insert: text }, selection: { anchor: text.length } })
  scroll()
  expect(view.contentDOM.querySelectorAll(".cm-md-diagram")).toHaveLength(2)
  view.dispatch({ changes: { from: 0, to: text.indexOf("```mermaid", 5) } })
  await vi.advanceTimersByTimeAsync(20)
  expect(mermaid.render).not.toHaveBeenCalled()

  await vi.advanceTimersByTimeAsync(1000)
  vi.useRealTimers()
  await vi.waitFor(() => expect(theme()).toBe("light"))
  expect(mermaid.render.mock.calls.map(([, code]) => code)).toEqual(["graph TD flick 1"])
})

/** A kind of diagram drawn for the first time is waited for in the middle. */
it("sets the colours for a diagram once the one before it is done", async () => {
  let arrived = () => {}
  const set = vi.spyOn(mermaid, "initialize")
  mermaid.render.mockImplementationOnce((_id, code) => new Promise((resolve) => { arrived = () => resolve({ svg: `<svg>${code}</svg>` }) }))
  const text = "```mermaid\nlate one\n```\n\n```mermaid\nlate two\n```\n\nend"
  view = new EditorView({ parent: document.body, state: EditorState.create({ doc: text, selection: { anchor: text.length }, extensions: liveDiagrams }) })
  await vi.waitFor(() => expect(mermaid.render).toHaveBeenCalledTimes(1))
  await new Promise((resolve) => setTimeout(resolve, 20))
  expect(set).toHaveBeenCalledTimes(1)
  arrived()
  await vi.waitFor(() => expect(mermaid.render).toHaveBeenCalledTimes(2))
  expect(set).toHaveBeenCalledTimes(2)
  set.mockRestore()
})
