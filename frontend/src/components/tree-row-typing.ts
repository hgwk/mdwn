import { hangulKeys } from "@/lib/hangul-keys"

/** How long a pause ends the name being typed; VS Code's lists wait as long. */
const PAUSE = 800

/** What has been typed on the rows so far. One for the window, because there is
    one keyboard and a row is replaced as folders open and close. */
let typed = ""
let ending: ReturnType<typeof setTimeout> | undefined

/**
 * The row to go to for a character typed on `from`, among the rows drawn, or
 * undefined when the key is not part of a name. Null when it is but no name
 * starts that way.
 *
 * As the ARIA tree pattern has it: the next row whose name starts with what was
 * typed. One character pressed again goes on to the next such row, unless a
 * name really starts with it twice.
 */
export function rowForTyping(rows: HTMLElement[], from: HTMLElement, event: KeyboardEvent): HTMLElement | null | undefined {
  if (event.metaKey || event.ctrlKey || event.altKey || event.isComposing) return undefined
  if ([...event.key].length !== 1) return undefined
  // On its own a space presses the row; inside a name it is part of the name.
  if (event.key === " " && !typed) return undefined
  const first = !typed
  typed += event.key
  clearTimeout(ending)
  ending = setTimeout(() => { typed = "" }, PAUSE)

  const at = rows.indexOf(from)
  // A new name is looked for after this row; more of the same one may still be
  // the row it has led to.
  const next = [...rows.slice(at + 1), ...rows.slice(0, at + 1)]
  const found = startingWith(first ? next : [from, ...next], typed)
  if (found) return found
  const repeated = [...typed].every((character) => character === event.key)
  return repeated ? startingWith(next, event.key) : null
}

/** Compared by the keys pressed: a row is not a text field, so no input method
    composes on it and a Hangul name arrives letter by letter. */
function startingWith(rows: HTMLElement[], name: string): HTMLElement | null {
  const wanted = hangulKeys(name.toLowerCase())
  return rows.find((row) => hangulKeys((row.textContent ?? "").toLowerCase()).startsWith(wanted)) ?? null
}
