/** Text rewritten to use one kind of line break.
 *
 *  The source editor pins CodeMirror's separator to the one the file already
 *  uses, so that opening a Windows document does not rewrite it. The consequence
 *  at the other end is that CodeMirror then splits on only that string, so line
 *  breaks in text arriving from outside are not line breaks at all: measured in
 *  the running app, three newline-separated lines pasted into a CRLF document
 *  showed as one line of two special-character placeholders, and put two lone
 *  newlines into a file that had none. Dropping text in did exactly the same - a
 *  separate event, so a separate hole.
 *
 *  Both call this, so there is one rule rather than two copies of it. Text the
 *  reader is inserting is theirs to be written the file's way; nothing already on
 *  disk goes through here.
 */
export function withLineBreaksOf(text: string, separator: string): string {
  return text.replace(/\r\n|\r|\n/g, separator)
}

/** The line break most of the document uses, which becomes CodeMirror's only
 *  separator. Any other ending stays a visible character inside its line.
 *
 *  Picked by count, not by presence: one Windows line pasted into a Unix file
 *  used to make CRLF the separator, so every other line break became a character
 *  and the file drew as one huge line - and Enter then typed CRLF into it. A tie
 *  keeps the old order, CRLF before a bare CR before LF.
 */
export function lineSeparatorOf(content: string): string {
  let crlf = 0
  let cr = 0
  let lf = 0
  for (let index = 0; index < content.length; index += 1) {
    const code = content.charCodeAt(index)
    if (code === 13) {
      if (content.charCodeAt(index + 1) === 10) {
        crlf += 1
        index += 1
      } else {
        cr += 1
      }
    } else if (code === 10) {
      lf += 1
    }
  }
  if (crlf === 0 && cr === 0) return "\n"
  if (crlf >= cr && crlf >= lf) return "\r\n"
  if (cr >= lf) return "\r"
  return "\n"
}

/** What stands for a line break where an editor's documents are compared by
    character. Nothing a line can hold: in a file of mixed line breaks a "\n" may
    stand within what the editor takes for one line, and is not the same bytes. */
export const COMPARED_BREAK = "\ud800"
