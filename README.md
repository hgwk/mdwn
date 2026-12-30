<p align="center">
  <img src="docs/images/icon-192.png" width="96" height="96" alt="MDWN app icon">
</p>

<h1 align="center">MDWN</h1>

<p align="center">A Markdown editor for macOS that works on the folders you already have.</p>

<p align="center">
  <a href="https://github.com/hgwk/mdwn/releases/latest"><img src="https://img.shields.io/github/v/release/hgwk/mdwn" alt="Latest release"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue" alt="License: MIT"></a>
  <img src="https://img.shields.io/badge/platform-macOS%2013.3%2B-lightgrey" alt="Platform: macOS 13.3 or later">
  <img src="https://img.shields.io/badge/arch-Apple%20Silicon-lightgrey" alt="Architecture: Apple Silicon">
</p>

<p align="center"><b>English</b> · <a href="README.ko.md">한국어</a></p>

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/images/hero-dark.png">
    <img src="docs/images/hero-light.png" width="860" alt="MDWN showing a document called Launch plan: a heading, a note, a table and tasks drawn in place, with the folder in the sidebar">
  </picture>
</p>


MDWN is a Markdown editor for macOS that works on the folders you already have.
Open one, and its Markdown files are there to read and write, drawn as what they
mean while you type. The files stay ordinary files: there is no vault, database,
account, sync, backlink graph or plugin system.

- **Write in one view.** Headings, tables, tasks, code, mathematics, diagrams and
  pictures are drawn in place; press a place to edit it right there, in Markdown. What you
  type is what is saved, byte for byte.
- **Work beside other programs.** What an AI agent or another editor changes on disk
  shows within seconds, marked in the document and the sidebar, and never over an
  edit of yours that is not saved. The line you are reading stays where it is.
- **Find things.** Open a document by part of its name, search every file, go to a
  heading, and run any command by name.
- **Use it from a terminal.** `mdwn plan.md:42` opens a document at a line, and an
  agent can ask what you have selected.

## Install

MDWN needs **macOS 13.3 or later** on **Apple Silicon**.

> **Let an AI agent install it.** Paste this into Claude Code, Codex or Gemini CLI:
>
> ```text
> Read https://raw.githubusercontent.com/hgwk/mdwn/master/llms.txt and install MDWN on this Mac.
> ```

### Homebrew

```sh
brew install --cask hgwk/tap/mdwn
```

Then open it as step 3 below says. This adds the `mdwn` command as well.

### Download

1. Download `MDWN-<version>-arm64.zip` from
   [Releases](https://github.com/hgwk/mdwn/releases/latest) and unzip it.
2. Move `MDWN.app` to `/Applications`.
3. Open it. The app is not notarized by Apple, so macOS blocks it the first
   time. Go to **System Settings → Privacy & Security**, scroll down and press
   **Open Anyway** ([Apple's instructions](https://support.apple.com/en-us/102445)).
   In a terminal, this does the same:

   ```sh
   xattr -dr com.apple.quarantine /Applications/MDWN.app
   ```

To check the download first, put the `.sha256` file beside the zip and run
`shasum -a 256 -c MDWN-<version>-arm64.zip.sha256`.

### Build from source

An app built on your own Mac is not blocked. You need the Xcode Command Line
Tools (`xcode-select --install`), Go 1.25+ and Node.js 22.12+.

```sh
git clone https://github.com/hgwk/mdwn && cd mdwn
make deps      # the frontend's packages, and Wails
make install   # builds, then replaces /Applications/MDWN.app
open /Applications/MDWN.app
```

`make install` stops when MDWN is running rather than closing it over unsaved
edits. `make help` lists the rest.

## Use

Press `Cmd+O` and choose a folder. Its `.md` and `.markdown` files are listed in the
sidebar, and `Cmd+N` makes a new one. Edits are saved by themselves, when you pause and at least every five seconds while you type.

Every command is on the menu bar with its shortcut, and in the command palette
(`Cmd+Shift+P`) under the same name. One with nothing to act on is dimmed in the menus and
left out of the palette.
Holding Command by itself for a moment shows the shortcuts.

### Writing

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/images/blocks-dark.png">
    <img src="docs/images/blocks-light.png" width="860" alt="A Mermaid diagram, a formula and a code block drawn in a document">
  </picture>
</p>

A document opens to be read. Press a place, or type, and the line there shows its Markdown to
be edited; everything else stays drawn as what it means, as in Obsidian's live preview:

- headings, emphasis, `==highlight==`, links, bullets, quotes, rules, and tasks as
  checkboxes that can be pressed;
- code blocks, highlighted in the language their fence names, with the fence shown only while
  the caret is in the block;
- tables, with emphasis, code, links, pictures and mathematics in their cells, also
  inside a list item or a quote;
- callouts (`> [!NOTE]`; `[!NOTE]-` opens folded), footnotes (`[^1]`; pressing one goes
  to its note and back), tags (`#project/mdwn`) and the YAML block a document opens with;
- drawings made of box characters, which line up even with Hangul or emoji in them. A drawing or
  table too wide for the pane scrolls sideways, and is made to fit on paper;
- mathematics in TeX (`$x^2$`, `$$...$$`), drawn by KaTeX, and ```` ```mermaid ````
  diagrams, or the reason one cannot be drawn;
- pictures from the folder or the web; `![description|300](file.png)` is drawn 300 pixels
  wide, and `|300x200` sets the height too;
- the HTML that READMEs use: links, pictures, `<kbd>`, `<sup>`, `<mark>`, line breaks,
  centred headers, tables and `<details>`, which folds to its `<summary>`. No HTML in a document runs, and
  a block holding a tag MDWN does not know stays as text. A comment is a small mark.

Pressing a link follows it: a heading, another document in the folder, or a web or mail
address. On the line being written, Cmd-click does. Lines of Korean break between words. The arrow keys go into a drawn
table, diagram or formula and show its source.

- `Cmd+B` and `Cmd+I` make the selection, or the word the caret is in, bold or italic, and
  take it back. `Cmd+K` makes it a link. `Cmd+L` makes the line a task, then checks and
  unchecks it. `Cmd+Option+1` to `6` make headings, and `0` body text. The **Format** menu
  holds these and the rest.
- Enter goes on with a list or a quote, and on an empty item leaves it. Tab and Shift-Tab
  indent and outdent an item with the items under it, and keep the numbers in order.
- `Option+Up` and `Option+Down` move the line, the list item or the selected lines; with
  Shift they copy them.
- In a table, Tab goes to the next cell and Enter to the one below, each adding a row
  after the last. The palette has the commands for rows and columns while the caret is in
  one, and commands that insert a table, callout, code block, math block or rule.
- Typing `](` offers the folder's documents, and `](#` this document's headings. Dragging a
  document from the sidebar into the text links to it.
- Cmd-click adds a caret, Option-drag draws a column of them, and `Cmd+D` adds the next
  match. Typing a bracket, quote or emphasis mark over selected text wraps it.
- The chevron beside a heading folds its section, as do `Cmd+Option+[` and `]`.
- `Cmd+C` copies the Markdown. `Cmd+Shift+C` copies it formatted for Google Docs, Mail or
  Slack; with nothing selected, the whole document. It carries the HTML MDWN draws and leaves
  out comments, and a `<details>` block is copied and printed open. Code and TeX are copied to
  the letter, and tasks as ☑ and ☐.
- Formatted text pasted from a web page or a word processor arrives as Markdown: nested
  lists, tables, code and TeX included. `Cmd+Shift+V` pastes the plain text. A web address
  pasted over words links them.
- A pasted or dropped picture is saved as a new file (`pasted-image-<date>-<time>.png`)
  beside the document and embedded. Settings can put them in an `assets` folder there
  instead.
- `Cmd+Option+P` prints the whole document, or saves a PDF, on white and unfolded.

The footer counts words and characters, or the selection's, without the Markdown marks.

### Finding

- `Cmd+P` opens a document by part of its name or folder, in any order; the ones shown most
  recently come first.
- `Cmd+Shift+F` searches every document in the folder for the words typed, as one phrase.
  `Cmd+Option+C` matches case and `Cmd+Option+W` whole words. It stops at 200 matches, or
  after five seconds in a very large folder, and says so. Documents that iCloud Drive has not
  downloaded yet are passed over and counted; opening one downloads it.
- `Cmd+F` finds and replaces in the document, with regular expressions, and can select up to
  1,000 matches at once. A Hangul syllable is found whole, however the file composes it.
- `Cmd+Shift+O` goes to a heading.
- `Cmd+Option+\` shows the document's headings beside it, with the one you are reading
  marked. Press one to go to it. In a window too narrow for both, the text keeps the room.
- `Cmd+Option+Left` and `Right` go back to the document shown before, and forward.
- `Cmd+Option+O` lists the last ten folders opened; so does the folder's name under the
  sidebar.

### Files and tabs

Folders come first, then documents, by name, with numbers by value: `Chapter 2` before
`Chapter 10`. The buttons above the list make a document or a folder, sort the documents by
date modified, and close every folder. A new document can go straight into a folder: type
`notes/today`, and a missing folder is made.

`Cmd+Shift+D` duplicates the open document, and `Cmd+\` hides or shows the sidebar. With two
documents open, the button in the footer shows them side by side. Drag the sidebar's edge to
resize it; double-click the edge for the usual width.

Right-click a row to rename, move or colour it, show it in Finder, copy its path or move it
to the Trash, which always asks. A colour is the Finder's own label, and a folder can be
given an emoji or another character as its Finder icon. F2 or a double-click renames in the
row; open tabs and favorites follow, and nothing is ever overwritten. Drag a row onto a
folder to move it, or onto the empty part of the list to move it to the top folder. The star
on a row keeps it under Favorites, which are remembered for each folder and change no file.

`Cmd+Shift+]` and `[` go through the tabs, `Cmd+Shift+T` reopens the one closed last, and
`Option+Left` and `Right` move a focused one, as dragging does. A folder opens with the tabs it
had, each at its place, and the window where it was. Undo history and folded sections are kept
while a tab is open.

MDWN does not show symbolic links, which the sidebar counts, or names that begin with a dot. It
does not open files that are not UTF-8 text or are larger than 64 MB.

### Saving, and changes from outside

Closing a tab, quitting, switching folders or moving a document to the Trash saves what is left
first, and asks only when something could not be saved.

An open document with no unsaved edit takes what another program wrote within a couple of
seconds, and files added, renamed or removed appear in the sidebar. A document that is renamed or
moved inside the folder stays open and follows. If its file is deleted, MDWN says so and offers to
write it again.

- The margin marks what changed in an open document: a solid bar for added lines, a hatched one
  for changed lines, a wedge where lines were removed. The footer counts them; press the count to
  compare with the text before. `Cmd+Option+Shift+Down` and `Up` go from one to the next.
  Press a mark to see what was there, then put that one change back or keep it. Putting back is an
  edit of yours: it is saved, and undo takes it back.
- A changed or added document has a hollow diamond in the sidebar and on its tab until you open
  it. `Cmd+Option+N` opens the next one, and View > Mark Changed Documents as Seen clears them all.
  When more than 50 changed, one line says how many.
- These marks are kept in memory only: those in a document until its tab closes, and those on
  documents for the open folder and the last four before it.

When another program changes a document you are typing in, MDWN takes the change in and marks it. It
asks which version to keep instead when the change meets something you wrote in that tab, alters the
end of the document, or leaves too little of the text to be sure it is the same one. Keep both… is
offered when both can be kept, and shows them together before writing. Undo takes back your own
edits and never what came from outside; when a change reached something you had edited, undo starts
again from there.

While another program of yours still has the document open for writing, as `command > note.md` does,
MDWN waits for it and saves once it is done. After five seconds it says which program that is. It
cannot see a program on another computer that shares the folder.

**File > Past Versions…** lists what the document held before, to see beside the text of now and to
restore. MDWN keeps a version when a save replaces a text: about every ten minutes as you type, and
every time the text was another program's. Hourly ones stay for a day and daily ones for thirty days.
They are in the version store macOS has for every file, follow a document that is renamed or moved
on the same disk, and are not in your folder. Restoring keeps the text of now as a version first, and
undo takes it back. macOS keeps none on some external and network drives.

When a drive does not answer, MDWN says so after five seconds and lets you stop waiting and go back
to your documents.

If MDWN itself is stopped in the middle of a save, the document is whole: the text before or the text
after. What was typed since the last save can be lost. What the save left beside the document is cleared
when the folder is next read, an hour or more later.

A copy of an edit that cannot be saved is kept in `~/Library/Application Support/MDWN/Recovery`,
readable only by you: when another program changed the same lines or still has the file open, the
file is read-only, the disk is full, or a drive has not answered for six seconds. If MDWN ends
before the edit is saved, the next launch offers to compare, restore or discard it. When the file
has changed since, it can keep both, up to 2 MB.

A document whose file is gone gets a copy too, edited or not, until the file is back or you close it.
When the drive its folder is on is taken away, that is within a couple of seconds. Documents that save
normally are never copied.

### Settings

MDWN speaks English, Korean and Japanese. It follows the system, or the language chosen in its
settings, from the next time it opens. **MDWN > Look for a New Version…** opens the releases page in
your browser; the app itself never goes to the network.

`Cmd+,` opens the settings beside the document: language, theme, contrast, line width, spelling, where pasted
pictures go, the terminal command and the guide for AI agents. MDWN follows the system's light or
dark setting, and its Reduce Motion and Increase Contrast. Spelling starts off, because names and
code are underlined as well; nothing is corrected on its own. `Cmd+=`, `Cmd+-` and `Cmd+0` size the
whole window's contents.

## Command line and AI agents

The app is also the `mdwn` command. Settings > Terminal command links it at
`~/.local/bin/mdwn`, says whether a terminal finds it, and removes it. A file or link
that is not MDWN's own is left alone; the link of an MDWN that was moved away can be
replaced. `make install-cli` points the link at the installed app from a source
checkout. Settings > Guide for AI agents does what `mdwn skill setup` and `mdwn skill
remove` do, and shows which files they write before you press anything.

```sh
mdwn notes/plan.md:42        # open a document at a line, starting MDWN if needed
mdwn ~/notes                 # open a folder
mdwn --wait draft.md         # return when its tab is closed (Markdown files only)
mdwn --wait --json draft.md  # then say whether the file changed, and which lines
mdwn --note "Only section 3, please" --from Claude plan.md  # say something above it
mdwn diff old.md new.md      # two documents side by side, without opening either
mdwn current --json          # the folder, document, caret line and tabs in front of you
mdwn selection --json        # the text you have selected
mdwn skill setup             # teach AI agents on this computer to use it
```

A document opened by `mdwn` or an agent while you are typing opens in a tab at once, and
comes to the front when you pause.

`mdwn --wait` works as the editor of a program that hands over a `.md` file:
`EDITOR="mdwn --wait" claude`, then Ctrl+G. Codex and pi use the same key, and OpenCode
Ctrl+X E. It does not suit git, whose
commit message is not a `.md` file. While it waits, the terminal names the document
to close; Ctrl+C there ends Claude Code itself. When you close the document, MDWN goes
back to the folder you had open, and leaves the other one out of your recent folders
unless it was already there. `--wait` also ends when another folder is opened, since
that closes the tab. `--json` gives line numbers and never the text, and closing
a tab is not an approval.

A note is shown as plain text above its document, always marked as sent with the
`mdwn` command, until you dismiss it. It is not written anywhere. A comparison
follows its files as they change on disk; press the tab in front to leave it and
return to the document.

`mdwn current` also says when a document could not be saved and why, such as
`changed-on-disk` or `read-only`, so an agent knows to leave that file alone.

To hand a document to an agent from the app, Copy Reference for Agent
(`Cmd+Shift+Option+C`) copies the open document, and the lines selected in it, as a
reference Claude Code reads: `@/notes/plan.md#L12-20`. A path with a space, or with
anything a shell would act on, is put in double quotes. Claude Code attaches those
lines; Codex takes the reference as text. `mdwn '/notes/plan.md#L12-20'`
opens the same place, without the `@`. Send Reference to Terminal
(`Cmd+Option+K`) puts the same reference on the input line of an open rex or tmux
pane, and a note to go with it, such as "make this shorter", when you write one. Both are also in the menu of a tab, a document or a folder, for the whole of
it. MDWN never presses Return there, and never sends the text itself. The
document is saved first, so the line numbers are the ones on disk.

The command talks to the running app over a socket only your account can open.
Nothing goes over the network. `current` never includes a document's text;
`selection` gives only what you selected. No command changes a document: an agent
edits the file on disk, and MDWN follows it.

## Make MDWN the default for Markdown

Open the app once, select any Markdown file in Finder and use **Get Info → Open with → MDWN →
Change All**. A file opened from Finder opens its folder too.

## Development

MDWN is Go and Wails 2 for the window and the files, and React, TypeScript and CodeMirror 6 for the
interface, with shadcn/ui and IBM Plex. Wails 3 was still beta when it was begun; `internal/` does not
depend on Wails, so a move stays contained. [AGENTS.md](AGENTS.md) holds the repository's rules.

```sh
make deps      # needs Go 1.25+ and Node.js 22.12+; installs Wails too
wails dev      # the app, following changes to the source; $(go env GOPATH)/bin/wails if it is not on your PATH
make test      # every check: formatting, vet, Go and frontend tests
```

Run `wails generate module` after changing a Go method the frontend calls, and `make notices` after
changing a dependency: the app carries [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md). Shortcuts are in
[`frontend/src/lib/shortcuts.json`](frontend/src/lib/shortcuts.json), which the menus, the palette and the
guide read. `make release-zip` packages the app into `dist/`; the version is `info.productVersion` in
`wails.json`.

## License

[MIT](LICENSE). The packages the app is built of keep their own licenses, listed in
[THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
