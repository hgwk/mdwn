/** Where a row of the file tree draws its name and its nesting guides. */

/** A Finder label marks a row; it does not colour the words. The seven colours
    are deliberately the ones macOS uses and do not follow the palette, so that a
    red label here is the red the reader assigned in Finder - and as the colour of
    the name that made the name unreadable: measured in the running app in the
    light theme, a yellow-labelled document drew at 1.61 against the sidebar, and
    every one of the seven was under 4.5 there. Finder does not do this either. It
    puts a coloured mark beside the name and leaves the name alone, which is what
    the bar down the leading edge of the row already does.

    A row is its name. The tree drew a document icon on every file and a folder
    icon on every folder, so a sidebar of forty documents repeated the same two
    glyphs forty times and said nothing a reader could not already see from the
    name and the indent. What is left is the one mark that carries information:
    a folder's arrow, which points the way pressing it goes.

    The arrow sits in a gutter to the left of the text, so a folder's name and a
    document's name at the same depth start in the same place. */
const arrowGutter = 20
export const rowInset = 10
export const indentStep = 16

/** The sidebar is a fixed width, so an indent that keeps stepping right
    eventually eats the row it is indenting. Measured in the running app on a
    chain of sixteen folders: at level fourteen the name span was five pixels
    wide, at level fifteen it was zero, and that folder could not be opened
    because there was nothing left to press. Rows stop stepping once the name
    column reaches the floor below, so no row is ever a bare arrow. Depth past
    that point still reads from the guides and from the row above it. The floor
    is measured against the document offset, the larger of the two, so a folder
    and the documents inside it stop at the same place and stay aligned. */
export const defaultSidebarWidth = 256
const nameFloor = 96
/** Measured against the width the sidebar actually has, not a constant. It was
    256 here, which is only the default: the sidebar is resizable and the width
    is remembered, so the clamp was wrong at both ends of the range. At the widest
    it stopped six levels early, in a sidebar widened to see deeper structure. At
    the narrowest it was worse - still allowing eight levels, which leaves 38
    pixels for the name, under this floor and back to the failure the clamp exists
    to prevent. */
const deepestIndent = (sidebarWidth: number) =>
  Math.max(0, Math.floor((sidebarWidth - nameFloor - arrowGutter - rowInset) / indentStep))
export const indentDepth = (depth: number, sidebarWidth: number) =>
  Math.min(depth, deepestIndent(sidebarWidth))

export const nameOffset = (depth: number, sidebarWidth: number) =>
  rowInset + arrowGutter + indentDepth(depth, sidebarWidth) * indentStep

/** One vertical rule per level of nesting, drawn on the row itself so a row three
    deep carries three of them and a top level row carries none. The indent alone
    said how deep a row was but not which folder it belonged to, and with the
    icons gone there was nothing else to read it from. Placed under the arrow of
    the folder each rule stands for, in the same ink as every other line here. */
export function nestingGuides(depth: number, sidebarWidth: number) {
  const drawn = indentDepth(depth, sidebarWidth)
  if (drawn < 1) return undefined
  return {
    backgroundImage: `repeating-linear-gradient(to right, var(--border) 0 1px, transparent 1px ${indentStep}px)`,
    backgroundPosition: "15px 0",
    backgroundSize: `${drawn * indentStep}px 100%`,
    backgroundRepeat: "no-repeat",
  }
}

