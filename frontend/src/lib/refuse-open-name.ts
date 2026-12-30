import { shortenName } from "@/lib/display-name"
import { formatAbsolutePath, isSameOrDescendant, parseAbsolutePath, pathName } from "@/lib/remap-path"
import { t } from "@/lib/i18n"

/** Refuses a name in a folder that a document open here already has. The disk
    refuses a name that is taken, but a document whose file another program
    deleted is only in the window: two would be open at one path, and the text of
    the first could be neither saved nor told from the other's. `from` is what is
    being renamed or moved, which may keep its own. */
export function refuseOpenName(open: readonly { path: string }[], folder: string, name: string, from?: string) {
  const parent = parseAbsolutePath(folder)
  if (!parent) return
  const target = formatAbsolutePath(parent, [...parent.segments, name.trim()])
  const taken = open.find(({ path }) => isSameOrDescendant(path, target) && !(from && isSameOrDescendant(path, from)))
  if (taken) throw new Error(t("“{name}” is open here. Close it first, or choose another name.", { name: shortenName(pathName(taken.path)) }))
}

/** A document's name as the backend makes it of what was typed. */
export const documentFileName = (typed: string, ending = ".md") =>
  /\.(md|markdown)$/i.test(typed.trim()) ? typed.trim() : typed.trim() + ending

/** The folder a document or a folder is in. */
export function folderOfPath(path: string) {
  const parsed = parseAbsolutePath(path)
  return parsed ? formatAbsolutePath(parsed, parsed.segments.slice(0, -1)) : path
}
