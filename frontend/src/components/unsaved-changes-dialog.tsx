import { Button } from "@/components/ui/button"
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog"
import type { UnsavedAction } from "@/hooks/use-workspace"
import { summarizeNames } from "@/lib/display-name"

interface UnsavedChangesDialogProps {
  action: UnsavedAction | null
  resolving: boolean
  onResolve: (choice: "save" | "discard" | "cancel") => void
}

export function UnsavedChangesDialog({ action, resolving, onResolve }: UnsavedChangesDialogProps) {
  const names = action ? summarizeNames(action.documentNames) : ""
  return (
    <AlertDialog open={Boolean(action)}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{action?.title}</AlertDialogTitle>
          {/* The names come from the reader, and one long enough is an
              unbreakable run - the shape that pushed the trash prompt's buttons
              off the window. */}
          <AlertDialogDescription className="[overflow-wrap:anywhere]">
            {action?.description}{names ? ` Changed: ${names}` : ""}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={resolving} render={<Button variant="outline" />} onClick={() => onResolve("cancel")}>Cancel</AlertDialogCancel>
          <AlertDialogAction disabled={resolving} variant="outline" onClick={() => onResolve("discard")}>Discard</AlertDialogAction>
          <AlertDialogAction disabled={resolving} onClick={() => onResolve("save")}>{resolving ? "Working…" : "Save"}</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
