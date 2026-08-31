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
