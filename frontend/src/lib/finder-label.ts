import { t } from "@/lib/i18n"

export const finderLabels = [
  { value: 0, name: "None", color: "transparent" },
  { value: 1, name: "Gray", color: "var(--finder-gray)" },
  { value: 2, name: "Green", color: "var(--finder-green)" },
  { value: 3, name: "Purple", color: "var(--finder-purple)" },
  { value: 4, name: "Blue", color: "var(--finder-blue)" },
  { value: 5, name: "Yellow", color: "var(--finder-yellow)" },
  { value: 6, name: "Red", color: "var(--finder-red)" },
  { value: 7, name: "Orange", color: "var(--finder-orange)" },
] as const

export function finderLabelColor(label: number) {
  return finderLabels.find((item) => item.value === label)?.color ?? "transparent"
}

/** What a row's star, colour bar and mark show, for a reader who hears the row. */
export function rowMarks(favorite: boolean, label: number, changed = "") {
  const name = label > 0 && finderLabels.find((item) => item.value === label)?.name
  return `${favorite ? t(", Favorite") : ""}${name ? t(", {color} label", { color: t(name) }) : ""}${changed && `, ${changed}`}`
}
