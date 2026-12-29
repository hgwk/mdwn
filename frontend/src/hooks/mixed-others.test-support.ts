import { type MixedDisk, within } from "./mixed-disk.test-support"
import { listeners } from "./use-workspace.test-support"

export const pick = <T,>(items: readonly T[], at: number): T | undefined => items[at % Math.max(1, items.length)]

/** Each line with what ends it. */
export const wholeLines = (text: string) => text.split(/(?<=\n)/)

/** The text with a mark at the end of one of its lines, before what ends it. */
export function atLineEnd(text: string, line: number, mark: string) {
  const lines = text.split("\n")
  const at = line % lines.length
  lines[at] = lines[at].replace(/\r?$/, (end) => mark + end)
  return lines.join("\n")
}

/** What is done to the files and to the disk by anyone but the reader. The
    numbers pick among what there is to do it to. */
export function otherPrograms(disk: MixedDisk): Record<string, (a: number, b: number) => unknown> {
  const programs: Record<string, (a: number, b: number) => unknown> = {
    edit: (a, b) => {
      const path = pick(disk.reachable(), a)
      if (!path) return
      const lines = disk.files.get(path)!.content.split("\n")
      lines.splice(b % (lines.length + 1), 0, `o${disk.marks += 1};`, "")
      disk.outside(path, lines.join("\n"))
    },
    /** Emptied and written again, with a moment in between when it ends early. */
    rewrite: (a, b) => {
      const path = pick(disk.reachable(), a)
      if (!path) return
      const { content } = disk.files.get(path)!
      const lines = content.split("\n")
      lines.splice(b % (lines.length + 1), 0, `o${disk.marks += 1};`, "")
      const whole = lines.join("\n")
      const cut = whole.slice(0, b * 7 % whole.length)
      disk.put(path, cut)
      listeners.get("mdwn:disk-changed")?.()
      disk.halfway.set(path, { cut, whole })
      setTimeout(() => disk.finish(path), [1, 20, 400][a % 3])
    },
    /** Emptied and written again, with rests in between as “command > file” has. */
    pieces: (a, b) => {
      const path = pick(disk.reachable(), a)
      if (!path || disk.halfway.has(path)) return
      const whole = `${disk.files.get(path)!.content}\no${disk.marks += 1};\n`
      const write = (part: number) => {
        const before = disk.halfway.get(path)
        if (part && (before?.whole !== whole || disk.files.get(path)?.content !== before.cut)) return
        if (part === 3) return disk.finish(path)
        const cut = whole.slice(0, Math.floor(whole.length * part / 3) + b % 7 * part).replace(/\r$/, "")
        disk.put(path, cut)
        listeners.get("mdwn:disk-changed")?.()
        disk.halfway.set(path, { cut, whole })
        setTimeout(() => write(part + 1), [700, 1500, 2500][a % 3])
      }
      write(0)
    },
    trim: (a, b) => {
      const path = pick(disk.reachable(), a)
      if (!path) return
      const lines = wholeLines(disk.files.get(path)!.content)
      lines.splice(b % lines.length, 1)
      disk.outside(path, lines.join(""))
    },
    remove: (a) => { const path = pick(disk.reachable(), a); if (path) disk.outside(path, null) },
    move: (a, b) => {
      const path = pick(disk.reachable(), a)
      const to = path && `${path.slice(0, 3)}m${b % 3}.md`
      if (!to || disk.files.has(to)) return
      disk.move(path, to)
    },
    remake: (a, b) => { const path = ["/w/a.md", "/w/b.md", "/v/d.md"][a % 3]; if (!disk.files.has(path) && !disk.isAway(path)) disk.outside(path, b % 2 ? `o${disk.marks += 1};\n` : "again\n") },
    agent: (a, b) => {
      const path = pick(disk.reachable(), a)
      if (path) disk.commands.push({ id: disk.marks += 1, command: "open", path, wait: b % 4 > 0 })
      listeners.get("mdwn:cli-request")?.()
    },
    focus: () => void window.dispatchEvent(new Event("focus")),
    slow: (a) => { disk.slow = [30, 300, 1200, 2500][a % 4] },
    quick: () => { disk.slow = 0 },
    hang: () => disk.hang(),
    answers: () => disk.answer(),
    fail: (a) => { disk.failing = a % 2 ? "full" : "read-only" },
    well: () => { disk.failing = null },
    /** On a line that is there, and not one of its own. */
    beside: (a, b) => {
      const path = disk.reachable()[a]
      if (!path) return
      disk.outside(path, atLineEnd(disk.files.get(path)!.content, b, `o${disk.marks += 1};`))
    },
    putBack: () => disk.putBack(),
    /** The drive one of the folders is on goes, and comes back as it was or changed elsewhere. */
    unplug: (a) => { disk.away = a % 3 ? "/w" : "/v" },
    plug: (a, b) => {
      const back = disk.away
      disk.away = null
      const path = back && a % 2 ? pick([...disk.files.keys()].filter((file) => within(file, back)), b) : undefined
      if (path) disk.outside(path, atLineEnd(disk.files.get(path)!.content, b, `o${disk.marks += 1};`))
    },
  }
  return Object.fromEntries(Object.entries(programs).map(([name, run]) => [name, (a, b) => {
    for (const path of [...disk.halfway.keys()]) disk.finish(path)
    return run(a, b)
  }]))
}
