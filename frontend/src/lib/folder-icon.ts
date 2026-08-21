/** The icons a folder can be given, as characters rather than image files.
 *
 *  A short, named list rather than every emoji there is: the point is to mark a
 *  few folders apart at a glance, and a picker with thousands of choices is a
 *  worse answer to that than twelve. Each carries a name so the menu reads as
 *  words with a mark beside them, the way Assign Color does. */
export const folderIcons = [
  { icon: "📓", name: "Notes" },
  { icon: "📕", name: "Book" },
  { icon: "✍️", name: "Drafts" },
  { icon: "📌", name: "Pinned" },
  { icon: "⭐", name: "Starred" },
  { icon: "🗂", name: "Archive" },
  { icon: "🔒", name: "Private" },
  { icon: "💡", name: "Ideas" },
  { icon: "🧪", name: "Experiments" },
  { icon: "📊", name: "Data" },
  { icon: "🌱", name: "Growing" },
  { icon: "✅", name: "Done" },
] as const
