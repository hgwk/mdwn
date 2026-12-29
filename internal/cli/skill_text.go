package cli

// stubMark is how a file this command wrote is told from anybody else's.
const stubMark = `mdwn-stub: "1"`

// skillStub is what is installed: enough for an agent to know when to ask, and
// nothing that a later version of the command would make wrong.
const skillStub = `---
name: mdwn
description: Show Markdown files to the user in the MDWN editor at a given line, and read which document, caret line and selected text the user has in front of them, via the mdwn CLI. Use when the user says "this paragraph", "what I selected" or "the file I have open", or when a Markdown file you wrote is ready for them to read.
metadata:
  ` + stubMark + `
---
<!-- Installed by "mdwn skill setup". Remove it with "mdwn skill remove". -->

Run ` + "`mdwn skill show`" + ` and follow the guide it prints. The guide comes from the
installed mdwn, so it describes the commands of that version.

If ` + "`mdwn`" + ` is not on ` + "`PATH`" + `, call ` + "`/Applications/MDWN.app/Contents/MacOS/MDWN`" + ` with
the same arguments.
`

const skillGuide = `# mdwn: guide for AI agents

MDWN is the Markdown editor the user reads and writes in. Its documents are
ordinary files: read and edit them with your own tools. MDWN shows a change on
disk by itself, usually within a second. Use ` + "`mdwn`" + ` only to put a document in
front of the user, or to learn what is in front of them.

If ` + "`mdwn`" + ` is not on ` + "`PATH`" + `, call ` + "`/Applications/MDWN.app/Contents/MacOS/MDWN`" + `
with the same arguments.

## Learn what the user means

- ` + "`mdwn selection --json`" + `: exactly the text they selected, which can be part of a
  line, as ` + "`{path, startLine, endLine, text, unsaved}`" + `. Run it first when they say
  "this paragraph", "what I selected" or "here". ` + "`unsaved: false`" + ` means the file on
  disk is what they see.
- ` + "`mdwn current --json`" + `: ` + "`workspace`" + ` (the open folder), ` + "`document`" + ` (the one in front),
  ` + "`line`" + ` (the caret), ` + "`selectionStart`" + ` and ` + "`selectionEnd`" + ` (lines, 0 for none) and
  ` + "`tabs`" + `. It never holds a document's text.

Neither starts MDWN. When it is not running they exit 1 and ` + "`--json`" + ` prints
` + "`{\"running\": false}`" + `. ` + "`selection`" + ` also exits 1 when nothing is selected, and
` + "`--json`" + ` prints ` + "`{\"running\": true, \"selected\": false}`" + `; the caret's ` + "`line`" + ` in
` + "`current`" + ` is then the best sign of where they are.

## Before you edit a file the user has open

Each entry in ` + "`tabs`" + ` has ` + "`save`" + `:

- ` + "`saved`" + `: the file on disk is what they see. Edit it.
- ` + "`edited`" + ` or ` + "`saving`" + `: they are typing. MDWN saves by itself in about a second;
  ask again before you edit. It takes in a change of yours elsewhere in the document,
  but one that meets theirs, or changes the last lines, stops their save and asks them.
- ` + "`failed`" + ` or ` + "`missing`" + `: their text could not be saved, or the file is gone. Do not
  write to it, even to fix it. Tell them where you talk to them, not by opening it,
  and say that the text on disk is not what they see. That holds when you only read
  the file for something else, too.

A ` + "`failed`" + ` one also has ` + "`problem`" + `. What to tell them for each:

- ` + "`changed-on-disk`" + `: the file changed while they were typing. The window asks which
  version to keep; only they can choose.
- ` + "`read-only`" + `: the file or its folder does not let MDWN write. Ask before you change
  that. MDWN does not try again by itself: they press Retry save, and you edit once
  it is ` + "`saved`" + `.
- ` + "`open-elsewhere`" + `: another program has the file open for writing, and the window
  names it. MDWN saves by itself once it is done. If it is a command of yours, let
  it finish or end it.
- ` + "`folder-unavailable`" + `: the folder was moved or deleted, or its drive is away. Leave
  the window open until it is back.
- ` + "`file-gone`" + `: as for ` + "`missing`" + `. Do not make the file again yourself.
- ` + "`other`" + `: the window gives the reason, as for a full disk. Ask them what it says.

Write a file in one go and close it. While a program has a document open for
writing, as ` + "`command > plan.md`" + ` does until it ends, MDWN holds the user's save back,
and they watch the text come in pieces. Make long output in a file elsewhere, and
put it in place once it is whole.

` + "`unsaved: true`" + ` in a selection means the lines on disk may differ. Find the place by
its text, not by its line numbers. ` + "`otherVersion: true`" + ` means the text is from before
the document changed, or from a recovered edit, and may be nowhere on disk.

## Show a document

- ` + "`mdwn <path>:<line>`" + `: open a document at a line, or at its last when it has no such
  line, which stderr then says. ` + "`mdwn <path>`" + ` opens it where the user left it. It
  starts MDWN if needed and brings its window to the front, so use it when the user
  asked to see something or your work is ready to read, not after every edit. While
  they are typing, it waits for a pause before it comes to the front.
- ` + "`mdwn <folder>`" + `: open a folder. This replaces the folder they have open and its
  tabs. So does opening a document outside that folder. Do it only when asked.
  It waits up to ten seconds for them to pause in their typing, and fails with
  "someone is writing in MDWN" if they do not, or with "something else was opened in
  MDWN first". Nothing was opened then: try again later.
- Only .md and .markdown files open, and only those that exist: write the file first.
  One path a command. A range, as ` + "`plan.md:12-20`" + ` or ` + "`plan.md#L12-20`" + `, opens at its
  first line. The second is how MDWN writes the references the user gives you.
- ` + "`mdwn diff <path> <path>`" + `: two documents side by side, read-only, without opening
  either or changing the folder. The first is on the left. It starts MDWN if needed,
  brings the window to the front, covers the document there until they close it, and
  prints nothing: to say what differs, compare the files yourself.
  It follows the files as they change. While it is up, ` + "`selection`" + ` names the file
  selected in, and ` + "`current`" + ` has ` + "`comparing`" + ` with both paths, the left one first, and
  a ` + "`line`" + ` of 0.
  Your own edit to an open document needs none of this: MDWN marks the lines you
  changed. To set it beside the old text all the same, copy the file to a temporary
  .md before you edit.
- ` + "`mdwn --note \"Only section 3, please\" --from \"Claude\" <path>:<line>`" + `: also say one
  thing above the document, until the user dismisses it. At most 300 characters, one
  line, shown as plain text and marked as sent with this command. Give your own
  name. Say what you need from them here, not in the document.

Exit 1 with "has not opened it yet" means the user is being asked something in the
window. Do not repeat the command; let them answer.

## Wait for the user

` + "`mdwn --wait <path>`" + ` returns when the user closes that document's tab. Use it only
when they agreed to review or edit something and then carry on. It can take as
long as they like, so run it in the background if you can. It exits 1 if MDWN
quits first. A document outside the open folder takes the user to its folder, and
back to theirs once it is closed.

` + "`mdwn --wait --json <path>`" + ` then prints ` + "`{path, changed, unreadable, changes}`" + `, comparing
the file on disk with what it was when the tab opened. Each entry in ` + "`changes`" + ` is
` + "`{line, lines, removed}`" + `: where it starts now, how many lines stand there now (0 when
some were only taken out) and how many earlier ones are gone. Read those lines from
the file. ` + "`path`" + ` is new if they renamed it. ` + "`unreadable: true`" + ` means the file is gone.

To ask for a review in one command:
` + "`mdwn --wait --json --note \"Is section 3 right?\" --from \"Claude\" <path>:<line>`" + `.

MDWN saves a document before its tab closes, or asks them when it cannot. So
` + "`changed: false`" + ` means that nothing they did reached the file. Do not say what they
changed then: say that you found no change.

Closing a tab is not approval, and ` + "`changed: false`" + ` is not either: it says only that
the tab is closed. Opening another folder closes it too, and another agent can do
that. Anyone's edits during the wait count as changes, yours too. They name lines and
not the earlier text, so keep a copy if you need that. If you need a yes or no, ask
for it where you talk to the user.

## If it cannot reach MDWN

` + "`operation not permitted`" + ` means your sandbox does not let commands use the app's
socket. It does not mean MDWN is closed. Say so, and ask the user to allow it or to
run the command themselves. In Claude Code on macOS the setting is
` + "`sandbox.network.allowUnixSockets`" + `, with the path
` + "`~/Library/Application Support/MDWN/cli/mdwn.sock`" + `.

Exit status: 0 done, 1 not done (the reason is on stderr), 2 a wrong command line.
`
