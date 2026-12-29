/** The marks the mixed-use tests put in a text: "r" for the reader's, "o" for
    another program's. Each is written once, so where it is can be told. */
export const marksIn = (text: string) => new Set(text.match(/[ro]\d+;/g) ?? [])

export const nameOf = (path: string) => path.slice(path.lastIndexOf("/") + 1)
export const versionOf = (content: string) => `v:${content}`

export const folderOf = (path: string) => path.slice(0, path.lastIndexOf("/"))
export const within = (path: string, folder: string) => path === folder || path.startsWith(`${folder}/`)
export const awayError = (root: string) => new Error(`workspace folder is unavailable: "${nameOf(root)}"`)

/**
 * Two folders, with MDWN and another program both writing in them, and a ledger
 * of the reader's marks: what a write took away that nobody chose to lose, and
 * what is nowhere any more.
 */
export class MixedDisk {
  files = new Map<string, { content: string; identity: string }>()
  copies = new Map<string, { id: string; savedAt: number; path: string; workspace: string; content: string; version: string; identity: string; base?: string }>()
  /** The reader's marks that have to be somewhere. */
  held = new Set<string>()
  /** Marks the reader chose to lose, which a save may take off the disk. */
  givenUp = new Set<string>()
  problems: string[] = []
  marks = 0
  folders = new Map([["/w", "root-/w"], ["/v", "root-/v"], ["/w/sub", "folder-1"]])
  trashed = new Map<string, { content: string; identity: string }>()
  away: string | null = null
  slow = 0
  failing: "full" | "read-only" | null = null
  quit = false
  commands: { id: number; command: string; path: string; wait: boolean }[] = []
  /** A drive that does not answer, and says nothing either. */
  private stuck = false
  hasHung = false
  private waiting: (() => void)[] = []
  /** Changes under way that the window is locked for. */
  changing = 0
  private last: Promise<unknown> = Promise.resolve()
  private run = 0
  made = 0
  mine = new Set<string>()

  constructor() {
    // One written on Windows, and one whose line breaks two programs have mixed.
    const breaks: Record<string, string[]> = { c: ["\r\n"], e: ["\r\n", "\n"] }
    for (const path of ["/w/a.md", "/w/b.md", "/w/c.md", "/w/sub/f.md", "/v/d.md", "/v/e.md"]) {
      const name = nameOf(path)[0]
      const ends = breaks[name] ?? ["\n"]
      this.put(path, Array.from({ length: 10 }, (_, line) => `${line % 2 ? "" : `${name}${line / 2}`}${ends[line % ends.length]}`).join(""))
    }
  }

  put(path: string, content: string) {
    this.files.set(path, { content, identity: this.files.get(path)?.identity ?? `id-${this.made += 1}` })
  }

  /** What another program is halfway through writing. Nobody but MDWN gets at a
      file before it is all there. */
  halfway = new Map<string, { cut: string; whole: string }>()
  finish(path: string) {
    const { cut, whole } = this.halfway.get(path) ?? {}
    this.halfway.delete(path)
    if (whole !== undefined && this.files.get(path)?.content === cut) this.put(path, whole)
  }

  /** The app as it starts again: what the last run was waiting for never comes. */
  restart() {
    this.mine.clear()
    this.run += 1
    this.changing = 0
    this.last = Promise.resolve()
    this.answer()
    this.quit = false
  }

  /** Another program's own doing: what it takes off the disk is not MDWN's to keep. */
  outside(path: string, content: string | null) {
    const before = this.files.get(path)
    if (content === null) this.files.delete(path)
    else this.put(path, content)
    if (before) for (const mark of marksIn(before.content)) if (!content?.includes(mark)) this.held.delete(mark)
  }

  /** A file, or a folder with all that is in it. */
  move(from: string, to: string) {
    for (const path of [...this.halfway.keys()]) this.finish(path)
    for (const [path, file] of [...this.files]) if (within(path, from)) {
      this.files.set(to + path.slice(from.length), file)
      this.files.delete(path)
    }
    const identity = this.folders.get(from)
    if (identity) this.folders.set(to, identity)
    this.folders.delete(from)
  }

  /** The reader's own doing, by which what is in it is given up. */
  trash(path: string) {
    for (const each of [...this.halfway.keys()]) this.finish(each)
    for (const [each, file] of [...this.files]) if (within(each, path)) {
      this.give(marksIn(file.content))
      this.trashed.set(each, file)
      this.files.delete(each)
    }
    this.folders.delete(path)
  }

  /** Another program puts the last thing thrown away back, as Finder does. */
  putBack() {
    const [path, file] = [...this.trashed].at(-1) ?? []
    if (!path || !file || this.files.has(path) || !this.folders.has(folderOf(path))) return
    this.trashed.delete(path)
    this.files.set(path, file)
  }

  /** The files another program can get at. */
  reachable() { return [...this.files.keys()].filter((path) => !this.isAway(path)) }

  /** Whether the drive the path is on is not there. */
  isAway(path: string) { return this.away !== null && within(path, this.away) }

  /** The reader's marks that would not be there if the app ended now. */
  notStored() {
    for (const path of [...this.halfway.keys()]) this.finish(path)
    const texts = [...this.files.values(), ...this.copies.values()].map(({ content }) => content)
    return [...this.held].filter((mark) => !texts.some((text) => text.includes(mark)))
  }

  give(marks: Iterable<string>) {
    for (const mark of marks) {
      this.held.delete(mark)
      this.givenUp.add(mark)
    }
  }

  listing(root: string) {
    if (this.isAway(root)) throw awayError(root)
    const entries = (folder: string): unknown[] => [
      ...[...this.folders].filter(([path]) => folderOf(path) === folder).map(([path, identity]) => ({
        name: nameOf(path), path, relative: path.slice(root.length + 1), isDir: true, label: 0, identity, children: entries(path),
      })),
      ...[...this.files].filter(([path]) => folderOf(path) === folder).sort().map(([path, { identity }]) => ({
        name: nameOf(path), path, relative: path.slice(root.length + 1), isDir: false, label: 0, identity,
      })),
    ]
    return { path: root, name: nameOf(root), identity: this.folders.get(root)!, tree: entries(root) }
  }

  get isStuck() { return this.stuck }
  hang() { this.stuck = this.hasHung = true }
  answer() {
    this.stuck = false
    for (const go of this.waiting.splice(0)) go()
  }

  /** One thing at a time, as the lock in app.go has it: behind a save that does
      not answer, nothing else does. */
  async alone<T>(work: () => Promise<T>): Promise<T> {
    const { run, last } = this
    let done = () => {}
    this.last = new Promise<void>((resolve) => { done = resolve })
    await last
    if (run !== this.run) await new Promise(() => {})
    try { return await work() } finally { done() }
  }

  async pause() {
    const { run, slow } = this
    if (slow) await new Promise((resolve) => setTimeout(resolve, slow))
    if (this.stuck) await new Promise<void>((resolve) => { this.waiting.push(resolve) })
    if (run !== this.run) await new Promise(() => {})
  }

  document(path: string) {
    if (this.isAway(path)) throw awayError(path.slice(0, 2))
    if (!this.files.has(path)) throw new Error(`"${nameOf(path)}" is no longer in this workspace`)
    const { content, identity } = this.files.get(path)!
    return { path, name: nameOf(path), content, version: versionOf(content), identity, readOnly: false }
  }
}
