import { describe, expect, it } from "vitest"

import { documentFloor, fitPanes } from "@/lib/fit-panes"
import { sidebarWidthRange } from "@/hooks/use-sidebar-width"
import { settingsWidthRange } from "@/components/settings-panel"

/** Both panes remember their width, and neither knew anything about the window
    or about the other one. Measured in the running app at 760x520 - the smallest
    window MDWN allows, from MinWidth in main.go - with both panes at the widths a
    reader can drag them to: the panes came to 420 and 340, and the document being
    edited was 0 pixels wide. Still focused, still typing, and not one character
    of it on screen. Reaching it takes nothing exotic: widen the panes on a large
    screen, then open MDWN on a laptop, because the widths are remembered. */
describe("fitting the panes around the document", () => {
  const wide = 1280

  it("leaves remembered widths alone when they fit", () => {
    expect(fitPanes({ room: wide, sidebar: 420, settings: 420 })).toEqual({ sidebar: 420, settings: 420 })
  })

  it("keeps the document above its floor in the smallest window MDWN allows", () => {
    const fitted = fitPanes({ room: 760, sidebar: 420, settings: 420 })

    expect(760 - fitted.sidebar - fitted.settings).toBeGreaterThanOrEqual(documentFloor)
  })

  /** The two minimums fit inside the smallest window with the floor to spare -
      196 + 232 + 320 is 748 - so no window MDWN can be resized to has to choose
      between a usable pane and a visible document. */
  it("never has to push a pane below its own minimum to do it", () => {
    for (const room of [760, 800, 900, 1024, 1280]) {
      const fitted = fitPanes({ room, sidebar: 420, settings: 420 })

      expect(fitted.sidebar).toBeGreaterThanOrEqual(sidebarWidthRange.minimum)
      expect(fitted.settings).toBeGreaterThanOrEqual(settingsWidthRange.minimum)
      expect(room - fitted.sidebar - fitted.settings).toBeGreaterThanOrEqual(documentFloor)
    }
  })

  /** The settings panel is opened to change something and closed again; the
      sidebar is how the reader moves around the workspace. So the transient one
      gives up its width first, and only then the other. */
  it("takes the room from the settings panel before the sidebar", () => {
    // 1000 rather than 900: at 900 the panel would have to go to 160 to spare the
    // sidebar, below its own 232 minimum, so there the sidebar has to give too.
    const fitted = fitPanes({ room: 1000, sidebar: 420, settings: 420 })

    expect(fitted.sidebar).toBe(420)
    expect(fitted.settings).toBe(1000 - 420 - documentFloor)
  })

  it("shrinks both once the panel alone cannot free enough", () => {
    const fitted = fitPanes({ room: 900, sidebar: 420, settings: 420 })

    expect(fitted.settings).toBe(settingsWidthRange.minimum)
    expect(fitted.sidebar).toBe(900 - settingsWidthRange.minimum - documentFloor)
  })

  it("shrinks the sidebar too once the settings panel is at its minimum", () => {
    const fitted = fitPanes({ room: 760, sidebar: 420, settings: 420 })

    expect(fitted.settings).toBe(settingsWidthRange.minimum)
    expect(fitted.sidebar).toBe(760 - settingsWidthRange.minimum - documentFloor)
  })

  /** With the panel closed the sidebar has the room to itself and should not be
      shrunk for a floor it is not crowding. */
  it("leaves the sidebar alone when the settings panel is closed", () => {
    expect(fitPanes({ room: 760, sidebar: 420, settings: 0 })).toEqual({ sidebar: 420, settings: 0 })
  })

  it("still keeps the document visible with only the sidebar in a narrow window", () => {
    const fitted = fitPanes({ room: 600, sidebar: 420, settings: 0 })

    expect(600 - fitted.sidebar).toBeGreaterThanOrEqual(documentFloor)
    expect(fitted.sidebar).toBeGreaterThanOrEqual(sidebarWidthRange.minimum)
  })

  /** Below anything MDWN's own minimum allows, a pane at its minimum is the last
      thing given up: two unusable panes and an unusable document is worse than a
      cramped document. */
  it("holds the panes at their minimums rather than collapsing them", () => {
    const fitted = fitPanes({ room: 300, sidebar: 420, settings: 420 })

    expect(fitted.sidebar).toBe(sidebarWidthRange.minimum)
    expect(fitted.settings).toBe(settingsWidthRange.minimum)
  })
})
