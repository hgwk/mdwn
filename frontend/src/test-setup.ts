/**
 * What jsdom does not have, for the measurement CodeMirror schedules.
 *
 * CodeMirror measures its own layout on a frame after an edit, and a test that
 * has finished by then leaves that frame to land on a torn-down document. jsdom
 * implements Range but not getClientRects on it, so the measurement threw where
 * nothing was waiting to catch it - an unhandled error in the output on roughly
 * one run in three, which is the kind of noise that teaches you to skim the rest.
 *
 * Answered the way jsdom would if it implemented it for a document with no
 * layout: nothing measured. That is the truthful answer here - jsdom lays nothing
 * out, so there are no rectangles - and it means a measurement is skipped rather
 * than silently given fabricated numbers a test might then assert on.
 */
if (typeof Range !== "undefined" && !Range.prototype.getClientRects) {
  Range.prototype.getClientRects = function getClientRects() {
    return Object.assign([], { item: () => null }) as unknown as DOMRectList
  }
  Range.prototype.getBoundingClientRect = function getBoundingClientRect() {
    return { x: 0, y: 0, top: 0, left: 0, right: 0, bottom: 0, width: 0, height: 0, toJSON: () => ({}) }
  }
}

/** Nor scrolling: with nothing laid out there is nowhere to scroll to. */
if (typeof Element !== "undefined" && !Element.prototype.scrollIntoView) {
  Element.prototype.scrollIntoView = () => {}
}
