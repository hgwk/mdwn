/** A document that was open, and the reader's place in it. */
export interface StoredTab {
  path: string
  /** Absent when the document was never brought to the front. */
  place?: { anchor: number; head: number; topOffset: number }
}

export interface StoredTabs {
  tabs: StoredTab[]
  active: string | null
}

const storageKey = (workspacePath: string) => `mdwn.tabs.v1:${workspacePath}`

/** Which folder's tabs are being opened, for as long as that takes. A run that
    ended in the middle leaves it behind, and the next one opens the folder
    without its tabs: a document that brings the window down would otherwise do
    it again at every launch, with no way to it from inside the app. */
const restoringKey = "mdwn.restoring-tabs"

export const abandonedRestore = () => localStorage.getItem(restoringKey)
export const markRestoring = (workspacePath: string) => localStorage.setItem(restoringKey, workspacePath)
export const clearRestoring = () => localStorage.removeItem(restoringKey)

export function storeTabs(workspacePath: string, stored: StoredTabs) {
  if (stored.tabs.length) localStorage.setItem(storageKey(workspacePath), JSON.stringify(stored))
  else localStorage.removeItem(storageKey(workspacePath))
}

const isOffset = (value: unknown) => Number.isSafeInteger(value) && (value as number) >= 0

/** Checked field by field: what is in storage may be from another version. */
export function storedTabs(workspacePath: string): StoredTabs {
  try {
    const value = JSON.parse(localStorage.getItem(storageKey(workspacePath)) ?? "null")
    const tabs = (Array.isArray(value?.tabs) ? value.tabs : []).flatMap((tab: Partial<StoredTab> | null) => {
      if (typeof tab?.path !== "string") return []
      const place = tab.place
      const usable = place && isOffset(place.anchor) && isOffset(place.head) && isOffset(place.topOffset)
      return [{ path: tab.path, ...(usable ? { place } : {}) }]
    })
    return { tabs, active: typeof value?.active === "string" ? value.active : null }
  } catch {
    return { tabs: [], active: null }
  }
}
