import { Button } from "@/components/ui/button"
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog"
import type { UnsavedAction } from "@/hooks/use-workspace"

interface UnsavedChangesDialogProps {
  action: UnsavedAction | null
  onResolve: (choice: "save" | "discard" | "cancel") => void
}

export function UnsavedChangesDialog({ action, onResolve }: UnsavedChangesDialogProps) {
  const names = action?.documentNames.join(", ")
  return (
    <AlertDialog open={Boolean(action)}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{action?.title}</AlertDialogTitle>
          <AlertDialogDescription>
            {action?.description}{names ? ` Changed: ${names}` : ""}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel render={<Button variant="outline" />} onClick={() => onResolve("cancel")}>Cancel</AlertDialogCancel>
          <AlertDialogAction variant="outline" onClick={() => onResolve("discard")}>Discard</AlertDialogAction>
          <AlertDialogAction onClick={() => onResolve("save")}>Save</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
