import { useLayoutEffect, useState } from "react"

import { ShowCharacterPalette } from "../../wailsjs/go/main/App"
import { Button } from "@/components/ui/button"
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import type { WorkspaceEntry } from "@/types"

/** One character, chosen from the palette this platform already has.
 *
 *  A list of a dozen presets was the first answer and the wrong one: the system's
 *  own emoji palette is what a reader here already knows, and it holds everything.
 *  It types into whatever has keyboard focus rather than handing a value back, so
 *  the field below is focused first and then the palette is asked for. Control +
 *  Command + Space opens it too, which is why the hint says so rather than
 *  offering a button for it. */
export function SetIconDialog({
  entry, onOpenChange, onSet,
}: {
  entry: WorkspaceEntry | null
  onOpenChange: (open: boolean) => void
  onSet: (path: string, icon: string, expectedIdentity: string) => Promise<void>
}) {
  const [icon, setIcon] = useState("")
  const [refusal, setRefusal] = useState<string | null>(null)

  useLayoutEffect(() => {
    if (!entry) return
    setIcon("")
    setRefusal(null)
    // After the field has taken focus, so the pick lands in it.
    const opening = window.setTimeout(() => void ShowCharacterPalette(), 120)
    return () => window.clearTimeout(opening)
  }, [entry])

  const submit = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!entry || !icon.trim()) return
    try {
      await onSet(entry.path, icon.trim(), entry.identity ?? "")
      onOpenChange(false)
    } catch (cause) {
      setRefusal(String(cause).replace(/^Error:\s*/, ""))
    }
  }

  return (
    <Dialog open={Boolean(entry)} onOpenChange={onOpenChange}>
      <DialogContent>
        <form onSubmit={submit}>
          <DialogHeader>
            <DialogTitle>Set icon</DialogTitle>
            <DialogDescription>
              {refusal
                ? <span role="alert" className="block min-w-0 break-words text-destructive [overflow-wrap:anywhere]">{refusal}</span>
                : <>The character becomes this folder's icon. Press <kbd className="font-sans">⌃⌘Space</kbd> for the palette.</>}
            </DialogDescription>
          </DialogHeader>
          <Input
            className="my-5 min-w-0 text-center text-2xl"
            aria-label="Icon character"
            autoComplete="off"
            autoFocus
            value={icon}
            onChange={(event) => { setIcon([...event.target.value].slice(-1).join("")); setRefusal(null) }}
            placeholder="🙂"
          />
          <DialogFooter>
            <DialogClose render={<Button type="button" variant="outline" />}>Cancel</DialogClose>
            <Button type="submit" disabled={!icon.trim()}>Set</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
