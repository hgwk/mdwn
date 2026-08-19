const shortcuts = [
  ["New document", "⌘N"],
  ["New folder", "⇧⌘N"],
  ["Open folder", "⌘O"],
  ["Save", "⌘S"],
  ["Close tab", "⌘W"],
  ["Duplicate", "⇧⌘D"],
  ["Toggle source", "⇧⌘M"],
  ["Toggle sidebar", "⌘\\"],
] as const

export function ShortcutGuide({ visible }: { visible: boolean }) {
  if (!visible) return null
  return (
    <aside className="pointer-events-none fixed end-3 top-14 z-50 w-56 border bg-popover p-2 text-[11px] text-popover-foreground shadow-lg" aria-label="Keyboard shortcuts">
      {shortcuts.map(([label, keys]) => (
        <div key={label} className="flex items-center justify-between px-2 py-1.5">
          <span>{label}</span>
          <kbd className="text-muted-foreground">{keys}</kbd>
        </div>
      ))}
    </aside>
  )
}
