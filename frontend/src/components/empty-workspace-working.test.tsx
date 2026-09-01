// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

import { EmptyWorkspace } from "@/components/empty-workspace"

/** Opening a folder is not always quick. Measured on a home directory as the
    workspace: the scan walked 113,066 folders to a depth of 24 and took 21.4
    seconds, and picking one's home folder is an ordinary thing to try.
 *
 *  For those seconds the screen says "Opening…" on the button itself, which is
 *  disabled while the work runs - and disabling the button a reader just pressed
 *  drops the focus to the body. The retry button beside it already guards that
 *  with useFocusWhileWorking, and its comment says why; the Open folder button,
 *  which is the one on the very first screen and the one most readers press, did
 *  not. Nothing announced the wait either, where the save strip announces its own
 *  with an sr-only status. */
describe("the first screen while a folder is opening", () => {
  afterEach(cleanup)

  const show = (busy: boolean) => render(
    <EmptyWorkspace
      busy={busy}
      error={null}
      recentName="notes"
      onOpen={async () => {}}
      onRetryRecent={async () => {}}
    />,
  )

  /** The focus half of this is not tested here, and deliberately. jsdom leaves
      document.activeElement on a button after it is disabled - measured:
      "BUTTON|Opening…|disabled=true" - so an assertion about the focus passes
      whether or not the guard is applied. The browser drops it to the body, which
      is what field-refusal's own comment records having measured twice in the
      running app. A test that cannot fail is worse than none, so what stands here
      is the announcement, which jsdom can see. */
  it("says that it is working, where it can be heard", () => {
    show(true)

    const said = screen.getByRole("status")

    expect(said.textContent).toMatch(/opening/i)
  })

  it("says nothing about working when it is not", () => {
    show(false)

    expect(screen.queryByRole("status")).toBeNull()
  })

})
