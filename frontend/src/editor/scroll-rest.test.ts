// @vitest-environment jsdom
import { EditorState } from "@codemirror/state"
import { EditorView } from "@codemirror/view"
import { afterEach, beforeEach, expect, it, vi } from "vitest"

import { atRest, isFlying, scrollRest } from "@/editor/scroll-rest"

let view: EditorView
beforeEach(() => {
  vi.useFakeTimers()
  view = new EditorView({ parent: document.body, state: EditorState.create({ doc: "text", extensions: scrollRest }) })
})
afterEach(() => {
  view.destroy()
  vi.useRealTimers()
})
function scroll(steps: number, px: number) {
  for (let step = 0; step < steps; step += 1) {
    vi.advanceTimersByTime(16)
    view.scrollDOM.scrollTop += px
    view.scrollDOM.dispatchEvent(new Event("scroll"))
  }
}

it("puts off what is asked for in a flick until the page is still", () => {
  const run = vi.fn(() => true)
  scroll(3, 300)
  atRest(view, run)
  scroll(20, 300)
  expect(run).not.toHaveBeenCalled()
  vi.advanceTimersByTime(200)
  expect(run).toHaveBeenCalledTimes(1)
})

/** What is drawn while it still moves has its room before it is looked at. */
it("does not wait for the end of a flick that is running out", () => {
  const run = vi.fn(() => true)
  scroll(20, 300)
  atRest(view, run)
  scroll(3, 40)
  expect(run).not.toHaveBeenCalled()
  scroll(1, 20)
  expect(run).toHaveBeenCalledTimes(1)
})

it("does it at once on a still page, while reading on, and after one jump", () => {
  const run = vi.fn(() => true)
  atRest(view, run)
  scroll(10, 20)
  atRest(view, run)
  vi.advanceTimersByTime(1000)
  scroll(1, 5000)
  atRest(view, run)
  expect(run).toHaveBeenCalledTimes(3)
})

it("does what was put off a frame at a time, passing over what is no longer wanted", () => {
  const done: number[] = []
  scroll(20, 300)
  for (const each of [1, 2, 3, 4]) atRest(view, () => each !== 2 && done.push(each) > 0)
  vi.advanceTimersByTime(121)
  expect(done).toEqual([1])
  vi.advanceTimersByTime(16)
  expect(done).toEqual([1, 3])
  vi.advanceTimersByTime(16)
  expect(done).toEqual([1, 3, 4])
})

/** Getting a long document ready for paper holds every timer up for seconds, and
    the diagrams the page then drew were put off until it had been printed blank. */
it("goes by the time that has passed when no timer has had its turn", () => {
  const run = vi.fn(() => true)
  scroll(20, 300)
  const now = performance.now()
  vi.spyOn(performance, "now").mockReturnValue(now + 5000)
  expect(isFlying(view)).toBe(false)
  atRest(view, run)
  expect(run).toHaveBeenCalledTimes(1)
  vi.restoreAllMocks()
})

it("does nothing more for an editor that is gone", () => {
  const run = vi.fn(() => true)
  scroll(3, 300)
  atRest(view, run)
  view.destroy()
  vi.advanceTimersByTime(1000)
  expect(run).not.toHaveBeenCalled()
})
