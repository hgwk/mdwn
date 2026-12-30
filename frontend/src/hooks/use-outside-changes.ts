import { outsideMarking } from "@/editor/outside-text"
import { frontEditor } from "@/lib/front-editor"
import { useOutsideChangeCount } from "@/lib/outside-change-count"

/** What the reader can do about the places marked as changed outside in the
    document on screen, and how many there are. Comparing takes the text from
    before them. With no change at the caret, putting one back or keeping it
    shows the next one first. */
export function useOutsideChanges(compareWithBefore: (content: string) => void) {
  const outsideChangeCount = useOutsideChangeCount()
  const go = (direction: 1 | -1) => {
    const view = frontEditor()
    if (view) outsideMarking()?.goToOutsideChange(view, direction)
  }
  return {
    outsideChangeCount,
    onNextChange: () => go(1),
    onPreviousChange: () => go(-1),
    onPutBackChange: () => {
      const view = frontEditor()
      if (view && !outsideMarking()?.putBackChange(view)) go(1)
    },
    onKeepChange: () => {
      const view = frontEditor()
      if (view && !outsideMarking()?.keepChange(view)) go(1)
    },
    onCompareChanges: () => {
      const [view, marking] = [frontEditor(), outsideMarking()]
      if (view && marking) compareWithBefore(marking.textBeforeOutsideChanges(view.state))
    },
    onClearChanges: () => {
      const view = frontEditor()
      if (view) outsideMarking()?.clearOutsideChanges(view)
    },
  }
}
