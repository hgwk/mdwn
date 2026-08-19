export function remapPath(path: string, oldPath: string, newPath: string, directory: boolean) {
  if (path === oldPath) return newPath
  if (!directory || !path.startsWith(oldPath)) return path
  const boundary = path.at(oldPath.length)
  return boundary === "/" || boundary === "\\" ? newPath + path.slice(oldPath.length) : path
}

export function pathName(path: string) {
  return path.split(/[\\/]/).at(-1) ?? path
}

export function isSameOrDescendant(path: string, parent: string) {
  if (path === parent) return true
  if (!path.startsWith(parent)) return false
  const boundary = path.at(parent.length)
  return boundary === "/" || boundary === "\\"
}
