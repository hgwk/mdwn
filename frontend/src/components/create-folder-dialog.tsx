import { useState } from "react"

import { Button } from "@/components/ui/button"
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"

interface CreateFolderDialogProps {
  open: boolean
  parent: string
  onOpenChange: (open: boolean) => void
  onCreate: (parent: string, name: string) => Promise<void>
}

export function CreateFolderDialog({ open, parent, onOpenChange, onCreate }: CreateFolderDialogProps) {
  const [name, setName] = useState("")
  const submit = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!name.trim()) return
    try {
      await onCreate(parent, name.trim())
      setName("")
      onOpenChange(false)
    } catch {
      // The workspace status owns the filesystem error.
    }
  }
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <form onSubmit={submit}>
          <DialogHeader>
            <DialogTitle>New folder</DialogTitle>
            <DialogDescription>Create an ordinary folder in this workspace.</DialogDescription>
          </DialogHeader>
          <Input className="my-5" autoFocus value={name} onChange={(event) => setName(event.target.value)} placeholder="Folder name" />
          <DialogFooter>
            <DialogClose render={<Button type="button" variant="outline" />}>Cancel</DialogClose>
            <Button type="submit" disabled={!name.trim()}>Create</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
