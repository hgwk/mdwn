import { Button } from "@/components/ui/button"
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog"
import type { WorkspaceEntry } from "@/types"

interface TrashEntryDialogProps {
  entry: WorkspaceEntry | null
  onOpenChange: (open: boolean) => void
  onTrash: (path: string) => Promise<void>
}

export function TrashEntryDialog({ entry, onOpenChange, onTrash }: TrashEntryDialogProps) {
  return (
    <AlertDialog open={Boolean(entry)} onOpenChange={onOpenChange}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Move “{entry?.name}” to Trash?</AlertDialogTitle>
          <AlertDialogDescription>{entry?.isDir ? "The folder and everything inside it" : "The document"} can be recovered from the macOS Trash.</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel render={<Button variant="outline" />}>Cancel</AlertDialogCancel>
          <AlertDialogAction render={<Button variant="destructive" />} onClick={() => { if (entry) void onTrash(entry.path).then(() => onOpenChange(false)).catch(() => undefined) }}>
            Move to Trash
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
