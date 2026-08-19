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

  useEffect(() => setName(entry?.name ?? ""), [entry])

  const submit = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!entry || !name.trim()) return
    try {
      await onRename(entry.path, name.trim())
      onOpenChange(false)
    } catch {
      // The workspace status owns the filesystem error; keep this dialog open.
    }
  }

  return (
    <Dialog open={Boolean(entry)} onOpenChange={onOpenChange}>
      <DialogContent>
        <form onSubmit={submit}>
          <DialogHeader>
            <DialogTitle>Rename {entry?.isDir ? "folder" : "document"}</DialogTitle>
            <DialogDescription>The item stays in its current folder.</DialogDescription>
          </DialogHeader>
          <Input className="my-5" autoFocus value={name} onChange={(event) => setName(event.target.value)} />
          <DialogFooter>
            <DialogClose render={<Button type="button" variant="outline" />}>Cancel</DialogClose>
            <Button type="submit" disabled={!name.trim()}>Rename</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
