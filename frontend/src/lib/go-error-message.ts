import { shortenName } from "@/lib/display-name"
import { folderProblem } from "@/lib/folder-problem"
import { readGoQuotedName } from "@/lib/go-quoted-name"
import { backendMessage } from "@/lib/i18n"

export { readGoQuotedName }

/**
 * The message as the backend wrote it, escapes and all.
 *
 * Go composes these with %q, so a name is quoted and anything awkward inside it
 * is escaped. The classifiers read that form, because readGoQuotedName is what
 * knows how to undo it - so they ask for this one rather than the readable one
 * below.
 */
export function rawErrorMessage(cause: unknown): string {
  return String(cause).replace(/^Error:\s*/, "").trim()
}

/**
 * The same message with the names as the reader wrote them, each bounded.
 *
 * Bounding belongs here rather than at the twenty-odd places the backend writes
 * a %q: this is the one point every backend message passes through on its way to
 * a reader, and the requirement - fit one line of an alert strip - is about
 * showing, not about the error. Measured before this: six refusal paths carried
 * a 200-character name into the strip whole, 234 to 305 characters on one line.
 * The backend's own shortName still bounds the sentences it composes centrally,
 * and shortening an already-short name changes nothing, so the two agree.
 *
 * Measured in the running app on a document called he said "hi".md: trashing it
 * after it had gone from disk said `"he said \"hi\".md" is no longer in this
 * workspace` - Go's escaping, shown to the reader as though the backslashes were
 * part of their filename. A tab in a name came out as \t and a newline as \n.
 * The tool for undoing this was already here; it was only ever pointed at
 * classifying, never at showing.
 */
export function displayErrorMessage(cause: unknown): string {
  const message = rawErrorMessage(cause)
  return folderProblem(message) ?? backendMessage(withReadableNames(message))
}

function withReadableNames(message: string): string {
  let readable = ""
  let index = 0
  while (index < message.length) {
    if (message[index] === '"') {
      const quoted = readGoQuotedName(message.slice(index))
      if (quoted) {
        readable += `"${shortenName(quoted.name)}"`
        index += quoted.end
        continue
      }
    }
    readable += message[index]
    index += 1
  }
  return readable
}
