import { KeepRecoveryCopy, RemoveRecoveryCopy } from "../../wailsjs/go/main/App"
import { expectTyping, putBackTyping, takeAllTyping, takeTyping, typedOnTheWay, typedSoFar } from "@/lib/held-typing"
import { folderOfPath } from "@/lib/refuse-open-name"
import { pathName } from "@/lib/remap-path"
import { t } from "@/lib/i18n"

/** The file something was typed for, as the folder's list had it when it was
    chosen: another one can be given the name before the reader is back at it. */
export interface TypedFor { identity: string; workspace: string }

interface Unopened extends TypedFor {
  /** What was typed for openings that are over. */
  text: string
  /** The one copy of that and of what is being typed now, once there is one. */
  copy: string
  /** What the copy holds, and what it is being given. */
  kept?: string
  writing?: string
  queue: Promise<unknown>
}
/** What was typed for documents that are not open, by path. */
const unopened = new Map<string, Unopened>()
/** Which file each one on its way was, when it was chosen. */
const awaited = new Map<string, TypedFor>()

/** An opening that takes longer has a copy made of what was typed for it. */
const SLOW_MS = 5000
/** The copy follows the typing at a pause of this long, or this often without one. */
const SETTLED_MS = 1000
const LONGEST_MS = 5000

const characters = (text: string) => {
  const count = [...text].length
  return t(count === 1 ? "The character" : "The {count} characters", { count })
}

/** A copy is put back as a document of its own. Under the name of the one it was
    typed for, putting it back would make these words all that document holds. */
const nameForCopy = (path: string) => path.replace(/(\.[^./]*)?$/, " (typed while opening)$1")

/** A message of the backend's, which ends without a full stop, and more after it. */
export const withSentence = (message: string, sentence: string) => sentence ? `${message}${/[.。]$/.test(message) ? "" : "."}${sentence}` : message

function entryFor(path: string, file: TypedFor) {
  const before = unopened.get(path)
  if (before && before.identity === file.identity) return before
  const entry: Unopened = { ...file, text: "", copy: "", queue: Promise.resolve() }
  unopened.set(path, entry)
  return entry
}

/** One write at a time, so that all of them are to one copy. */
function write(path: string, entry: Unopened, content: string) {
  if ((entry.writing ?? entry.kept) === content) return
  entry.writing = content
  entry.queue = entry.queue.then(async () => {
    try {
      entry.copy = await KeepRecoveryCopy(entry.copy, {
        path: nameForCopy(path), workspace: entry.workspace, content, version: "", identity: "", unopened: true,
      })
      entry.kept = content
    } catch {
      // Tried again with the next text, or when quitting asks for it.
    } finally {
      if (entry.writing === content) entry.writing = undefined
    }
  })
}

function removeCopy(entry: Unopened) {
  entry.queue = entry.queue.then(() => entry.copy ? RemoveRecoveryCopy(entry.copy) : undefined).catch(() => {})
}

/** Called as the reader's own choice begins to open. Answers with what is called
    once that has ended. */
export function awaitTyping(path: string, file: TypedFor) {
  const typingEnded = expectTyping(path)
  awaited.set(path, file)
  const began = Date.now()
  let seen = ""
  let written = 0
  const timer = window.setInterval(() => {
    const now = Date.now()
    const text = typedSoFar(path)
    const settled = text === seen
    seen = text
    if (!text || now - began < SLOW_MS || (!settled && now - written < LONGEST_MS)) return
    written = now
    const entry = entryFor(path, file)
    write(path, entry, entry.text + text)
  }, SETTLED_MS)
  return () => {
    window.clearInterval(timer)
    if (awaited.get(path) === file) awaited.delete(path)
    typingEnded()
  }
}

/** Has everything typed for documents on their way copied now, as quitting waits. */
export function keepTypedOnTheWay(paths: readonly string[]) {
  for (const path of paths) {
    // One still being made has no file yet, and is in no list.
    const entry = entryFor(path, awaited.get(path) ?? { identity: "", workspace: folderOfPath(path) })
    write(path, entry, entry.text + typedSoFar(path))
  }
}

/** Whether a copy on disk has all that was typed for it. */
export function typingIsKept(path: string) {
  const entry = unopened.get(path)
  return entry !== undefined && entry.kept === entry.text + typedSoFar(path)
}

/** No longer waits for documents whose text a copy has. It goes into one that
    comes after all as it does into one that failed. */
export function stopAwaiting(paths: readonly string[]) {
  for (const path of paths) {
    const entry = unopened.get(path)
    if (entry) entry.text += takeAllTyping(path)
  }
}

/** Those something has been typed for, and whether a copy has all of it. */
export const awaitedTyping = () => typedOnTheWay().map((path) => ({ name: pathName(path), kept: typingIsKept(path), opening: true }))

/** Keeps what was typed for a document that could not be opened, and says what
    becomes of it: going in minutes later, unannounced, it would be a surprise. */
export async function keepUnopened(path: string, file: TypedFor): Promise<string> {
  const text = typedSoFar(path)
  if (!text && unopened.get(path)?.identity !== file.identity) return ""
  const entry = entryFor(path, file)
  // Still held while it is written, which quitting waits for.
  write(path, entry, entry.text + text)
  await entry.queue
  entry.text += takeTyping(path) ?? ""
  return ` ${t(entry.kept === entry.text
    ? "{characters} you typed for it will go into it when it opens, and a recovery copy is offered when MDWN next starts."
    : "{characters} you typed for it will go into it when it opens, and until then are only in this window.", { characters: characters(entry.text) })}`
}

/** Called with a document that is open. Has what was typed for it earlier go in,
    or says that it is another file which has the name now. */
export function reclaimTyping(path: string, identity: string | undefined): string | undefined {
  const entry = unopened.get(path)
  if (!entry) return
  unopened.delete(path)
  if (entry.text && (!entry.identity || entry.identity !== identity)) {
    // Without what was typed since, which has gone into this one.
    write(path, entry, entry.text)
    return t("“{name}” is not the file it was. {characters} you typed for the earlier one were not put into it; a recovery copy is offered when MDWN next starts.",
      { name: pathName(path), characters: characters(entry.text) })
  }
  if (entry.text) putBackTyping(path, entry.text)
  removeCopy(entry)
}
