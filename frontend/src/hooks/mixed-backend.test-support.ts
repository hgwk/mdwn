import { awayError, folderOf, marksIn, type MixedDisk, nameOf, versionOf, within } from "./mixed-disk.test-support"
import { bindings, openedWorkspace } from "./use-workspace.test-support"

/** What stands after each line the documents began with. */
const breaksIn = (text: string) => new Map([...text.replace(/[ro]\d+;/g, "").matchAll(/([a-f]\d)(\r\n|\r|\n|$)/g)].map(([, line, end]) => [line, end]))

/** What takes workspaceMu in app.go. Copies are kept without it, and quitting is. */
const locked = ["RefreshWorkspace", "ReopenWorkspace", "ReadDocument", "SaveDocument", "RenameEntry", "MoveEntry", "TrashEntry",
  "ReadExternalFile", "ActivateOpenedFile"] as const
/** Of those, what the window takes nothing from the reader during. */
const whileLocked = new Set<string>(["ReopenWorkspace", "TrashEntry", "ActivateOpenedFile"])

/** Has the bindings read and write the disk as the backend does, slowly or not
    at all when it is told to. */
export function bindMixedDisk(disk: MixedDisk) {
  let root = "/w"
  bindings.RefreshWorkspace.mockImplementation(async () => { await disk.pause(); return disk.listing(root) })
  bindings.ReopenWorkspace.mockImplementation(async (path: string) => { 
    await disk.pause()
    const listed = disk.listing(path)
    root = path
    return listed
  })
  bindings.OpenWorkspace.mockImplementation(async () => openedWorkspace(disk.listing("/w")))
  /** The backend answers for the folder that is open, and nothing else. */
  const inFront = (path: string) => {
    if (disk.isAway(root)) throw awayError(root)
    if (!within(path, root)) throw new Error(`"${nameOf(path)}" is outside the active workspace`)
  }
  const read = async (path: string) => {
    await disk.pause()
    inFront(path)
    const document = disk.document(path)
    await disk.pause()
    return document
  }
  bindings.ReadDocument.mockImplementation(read)
  bindings.SaveDocument.mockImplementation(async (path: string, content: string, version: string, identity: string) => {
    await disk.pause()
    inFront(path)
    if (!disk.folders.has(folderOf(path))) throw new Error(`parent folder is missing from the workspace: "${nameOf(folderOf(path))}"`)
    if (disk.failing === "full") throw new Error(`"${nameOf(path)}" cannot be written here: no space left on device`)
    if (disk.failing === "read-only") throw new Error(`"${nameOf(path)}" is read-only`)
    const there = disk.files.get(path)
    if (!there && version) throw new Error(`"${nameOf(path)}" is no longer on disk`)
    if (there && (there.identity !== identity || versionOf(there.content) !== version)) {
      throw new Error(`"${nameOf(path)}" changed on disk since it was opened`)
    }
    for (const mark of marksIn(there?.content ?? "")) {
      if (!content.includes(mark) && !disk.givenUp.has(mark)) disk.problems.push(`a save took ${mark} out of ${path}`)
    }
    const before = breaksIn(there?.content ?? "")
    for (const [line, end] of breaksIn(content)) {
      if (end && before.get(line) && before.get(line) !== end) disk.problems.push(`a save changed the line break after ${line} in ${path}`)
    }
    disk.files.set(path, { content, identity: `id-${disk.made += 1}` })
    const saved = disk.document(path)
    await disk.pause()
    return saved
  })
  bindings.KeepRecoveryCopy.mockImplementation(async (id: string, edit: Omit<Parameters<typeof disk.copies.set>[1], "id" | "savedAt">) => {
    if (disk.quit) throw new Error("MDWN is quitting")
    const kept = id || `copy-${disk.made += 1}`
    disk.mine.add(kept)
    const base = edit.base ?? disk.copies.get(kept)?.base
    disk.copies.set(kept, { ...edit, base: base !== undefined && versionOf(base) === edit.version ? base : undefined, id: kept, savedAt: disk.made })
    return kept
  })
  bindings.RemoveRecoveryCopy.mockImplementation(async (id: string) => { disk.copies.delete(id) })
  bindings.RecoveryCopies.mockImplementation(async () => ({ copies: [...disk.copies.values()], damaged: 0, unreadable: 0, folder: "/support" }))
  bindings.RecoveryOriginal.mockImplementation(async (id: string) => {
    const path = disk.copies.get(id)?.path ?? ""
    const there = disk.isAway(path) ? undefined : disk.files.get(path)
    return { content: there?.content ?? "", readable: Boolean(there), missing: !there }
  })
  bindings.DiskWatchActive.mockResolvedValue(false)
  bindings.QuitApplication.mockImplementation(async () => {
    // Quitting has settled every edit, and keeps no copy more.
    if (!disk.quit) for (const id of disk.mine) disk.copies.delete(id)
    disk.quit = true
  })
  const there = (path: string, identity: string) => {
    inFront(path)
    const found = disk.folders.get(path) ?? disk.files.get(path)?.identity
    if (!found) throw new Error(`"${nameOf(path)}" is no longer in this workspace`)
    if (found !== identity) throw new Error(`"${nameOf(path)}" is not what MDWN listed here`)
  }
  const moved = async (path: string, to: string) => {
    if (disk.files.has(to) || disk.folders.has(to)) throw new Error(`"${nameOf(to)}" already exists`)
    const isDir = disk.folders.has(path)
    disk.move(path, to)
    const result = { workspace: disk.listing(root), oldPath: path, newPath: to, isDir, applied: true }
    await disk.pause()
    return result
  }
  bindings.RenameEntry.mockImplementation(async (path: string, name: string, identity: string) => {
    await disk.pause()
    there(path, identity)
    return moved(path, `${folderOf(path)}/${name}${disk.folders.has(path) ? "" : ".md"}`)
  })
  bindings.MoveEntry.mockImplementation(async (path: string, folder: string, identity: string, folderIdentity: string) => {
    await disk.pause()
    there(path, identity)
    there(folder, folderIdentity)
    return moved(path, `${folder}/${nameOf(path)}`)
  })
  bindings.TrashEntry.mockImplementation(async (path: string, identity: string) => {
    await disk.pause()
    there(path, identity)
    disk.trash(path)
    const result = { workspace: disk.listing(root), path, applied: true }
    await disk.pause()
    return result
  })
  // The mdwn command, whose --wait takes the window to the file and back.
  bindings.TakeCommands.mockImplementation(async () => disk.commands.splice(0))
  bindings.AnswerCommand.mockResolvedValue(undefined)
  bindings.CommandDocumentClosed.mockResolvedValue(undefined)
  bindings.OpenFile.mockImplementation(async (path: string) => {
    await disk.pause()
    if (!disk.files.has(path) || disk.isAway(path)) throw new Error(`"${nameOf(path)}" is no longer on disk`)
    return { documentIdentity: disk.files.get(path)!.identity, workspaceIdentity: "" }
  })
  bindings.ReadExternalFile.mockImplementation(async (path: string) => {
    inFront(path)
    return read(path)
  })
  bindings.ActivateOpenedFile.mockImplementation(async (path: string) => {
    await disk.pause()
    const document = disk.document(path)
    const workspace = disk.listing(folderOf(path))
    root = folderOf(path)
    await disk.pause()
    return { workspace, document }
  })
  for (const name of locked) {
    const answer = bindings[name].getMockImplementation()!
    bindings[name].mockImplementation(async (...asked: unknown[]) => {
      const locksTheWindow = whileLocked.has(name)
      if (locksTheWindow) disk.changing += 1
      try { return await disk.alone(() => answer(...asked)) } finally { if (locksTheWindow) disk.changing -= 1 }
    })
  }
}
