import { useEffect, useState } from "react"

import { Button } from "@/components/ui/button"
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import type { WorkspaceEntry } from "@/types"

interface RenameEntryDialogProps {
  entry: WorkspaceEntry | null
  onOpenChange: (open: boolean) => void
  onRename: (path: string, name: string) => Promise<void>
}

export function RenameEntryDialog({ entry, onOpenChange, onRename }: RenameEntryDialogProps) {
  const [name, setName] = useState("")
  const [refusal, setRefusal] = useState<string | null>(null)

  useEffect(() => {
    setName(entry?.name ?? "")
    setRefusal(null)
  }, [entry])

  const submit = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!entry || !name.trim()) return
    try {
      setRefusal(null)
      await onRename(entry.path, name.trim())
      onOpenChange(false)
    } catch (cause) {
      // The workspace banner also carries this, but it sits behind this modal's
      // dimmed overlay: submitting used to leave the dialog open saying nothing,
      // so pressing Rename again looked like it did nothing at all.
      setRefusal(String(cause).replace(/^Error:\s*/, ""))
    }
  }

  return (
    <Dialog open={Boolean(entry)} onOpenChange={onOpenChange}>
      <DialogContent>
        <form onSubmit={submit}>
          <DialogHeader>
            <DialogTitle>Rename {entry?.isDir ? "folder" : "document"}</DialogTitle>
            <DialogDescription>
              {refusal
                ? <span role="alert" className="text-destructive">{refusal}</span>
                : "The item stays in its current folder."}
            </DialogDescription>
          </DialogHeader>
          <Input className="my-5" autoFocus value={name} onChange={(event) => { setName(event.target.value); setRefusal(null) }} />
          <DialogFooter>
            <DialogClose render={<Button type="button" variant="outline" />}>Cancel</DialogClose>
            <Button type="submit" disabled={!name.trim()}>Rename</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
