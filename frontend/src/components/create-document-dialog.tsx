import { useState } from "react"

import { Button } from "@/components/ui/button"
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"

interface CreateDocumentDialogProps {
  open: boolean
  workspacePath: string
  onOpenChange: (open: boolean) => void
  onCreate: (parent: string, name: string) => Promise<void>
}

export function CreateDocumentDialog({ open, workspacePath, onOpenChange, onCreate }: CreateDocumentDialogProps) {
  const [name, setName] = useState("")
  const submit = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!name.trim()) return
    try {
      await onCreate(workspacePath, name.trim())
      setName("")
      onOpenChange(false)
    } catch {
      // The workspace status displays the filesystem error; keep this dialog open.
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <form onSubmit={submit}>
          <DialogHeader>
            <DialogTitle>New document</DialogTitle>
            <DialogDescription>Creates the file at the root of this workspace. MDWN adds .md if you leave the extension off.</DialogDescription>
          </DialogHeader>
          <Input className="my-5" autoFocus value={name} onChange={(event) => setName(event.target.value)} placeholder="notes.md" />
          <DialogFooter>
            <DialogClose render={<Button type="button" variant="outline" />}>Cancel</DialogClose>
            <Button type="submit" disabled={!name.trim()}>Create</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
