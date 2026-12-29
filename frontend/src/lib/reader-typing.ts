/** Long enough after a key to say the reader has stopped, and not only drawn breath. */
const PAUSE_MS = 1000
/** How long a program that asks for another folder waits for that pause. The mdwn
    command is told of either within openTime, in internal/control. */
export const PATIENCE_MS = 10_000

let lastKey = -Infinity
let composing = false

// Asked by what another program does, at any time, so it is always listened for.
// A key a syllable is composed with is one too. A syllable left unfinished is a
// pause like any other: the last one of a Korean sentence stays so until the next key.
if (typeof document !== "undefined") {
  const note = (event: Event) => {
    if (event instanceof KeyboardEvent && (event.metaKey || event.ctrlKey)) return
    if (!(event.target instanceof Element && event.target.closest("[role=tabpanel] .cm-content, textarea"))) return
    lastKey = Date.now()
    // A key the input method took, 229, says nothing of the syllable having ended.
    if (event.type === "compositionupdate") composing = true
    else if (event instanceof KeyboardEvent && !event.isComposing && event.keyCode !== 229) composing = false
  }
  document.addEventListener("keydown", note, true)
  document.addEventListener("compositionupdate", note, true)
  document.addEventListener("compositionend", () => { composing = false }, true)
}

export function readerIsTyping() {
  const since = Date.now() - lastKey
  // Less than nothing when the clock has been set back.
  return since >= 0 && since < PAUSE_MS
}

/** Runs at once, or as soon as the reader has paused. Answers with what calls it off. */
export function whenReaderPauses(run: () => void): () => void {
  let timer: number | undefined
  const look = () => {
    if (readerIsTyping()) timer = window.setTimeout(look, lastKey + PAUSE_MS - Date.now())
    else run()
  }
  look()
  return () => window.clearTimeout(timer)
}

/** Whether the reader has paused before this much time is over. */
export function readerPausesWithin(ms: number) {
  return new Promise<boolean>((resolve) => {
    let timer: number | undefined
    const callOff = whenReaderPauses(() => { window.clearTimeout(timer); resolve(true) })
    if (readerIsTyping()) timer = window.setTimeout(() => { callOff(); resolve(false) }, ms)
  })
}

/** Runs at once, unless a syllable is being composed: taking the field away then
    cuts it in two. The next begins with the key that ends one, so this waits for
    a pause and not for the end of the syllable. */
export function whenNoSyllableIsOpen(run: () => void) {
  if (composing) whenReaderPauses(run)
  else run()
}
