import { outsideMarking } from "@/editor/outside-text"
import { frontEditor } from "@/lib/front-editor"
import { useOutsideChangeCount } from "@/lib/outside-change-count"

/** What the reader can do about the places marked as changed outside in the
    document on screen, and how many there are. Comparing takes the text from
    before them. */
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
