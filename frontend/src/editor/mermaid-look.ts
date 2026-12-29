import type { MermaidConfig } from "mermaid"

import { prefersMoreContrast } from "@/lib/theme"

/**
 * The app's own colours and type for a diagram. Mermaid's themes come in greys
 * of their own and in Trebuchet, and it works its other colours out from the
 * ones it is given, for which it has to be told them in sRGB.
 */

/** A colour as it is seen over another, in sRGB. */
function seen(color: string, over: string): string {
  const context = typeof CanvasRenderingContext2D === "undefined" ? null : document.createElement("canvas").getContext("2d", { willReadFrequently: true })
  if (!context) return color
  for (const layer of [over, color]) {
    context.fillStyle = layer
    context.fillRect(0, 0, 1, 1)
  }
  return `#${[...context.getImageData(0, 0, 1, 1).data.slice(0, 3)].map((part) => part.toString(16).padStart(2, "0")).join("")}`
}

/** Shares told apart by how much ink is in them, none too deep to be written on. */
const shares = [10, 30, 4, 22, 36, 16]

/** The colours are read where the diagram stands: paper has the light ones. */
export function diagramLook(place: Element, width: number, dark: boolean): MermaidConfig {
  const styles = getComputedStyle(place)
  const background = styles.getPropertyValue("--background")
  const token = (name: string) => seen(styles.getPropertyValue(`--${name}`), background)
  const [page, ink, quiet, fill, strong, line] = ["background", "foreground", "muted-foreground", "muted", "accent", "border"].map(token)
  const share = (percent: number) => seen(`color-mix(in oklab, ${ink} ${percent}%, ${page})`, page)
  // Lines are drawn in these as well, which the faintest are lost as.
  const lined = (percent: number) => (prefersMoreContrast() ? share(36 + percent * 0.2) : share(12 + percent * 0.6))
  const wrong = token("destructive")
  return {
    theme: "base",
    // Left to itself it is drawn for a page of 1200, and made as small as the pane.
    gantt: { useWidth: Math.max(width, 480) },
    themeVariables: {
      darkMode: dark,
      fontFamily: styles.getPropertyValue("--font-sans"),
      background: page, primaryColor: fill, secondaryColor: strong, tertiaryColor: page,
      primaryTextColor: ink, secondaryTextColor: ink, tertiaryTextColor: ink, textColor: ink, titleColor: ink,
      primaryBorderColor: quiet, secondaryBorderColor: quiet, tertiaryBorderColor: line, lineColor: quiet,
      edgeLabelBackground: page, clusterBkg: page, clusterBorder: line,
      noteBkgColor: strong, noteTextColor: ink, noteBorderColor: quiet,
      labelBoxBkgColor: strong, activationBkgColor: strong,
      sectionBkgColor: fill, sectionBkgColor2: fill, altSectionBkgColor: page, gridColor: line,
      taskBkgColor: strong, taskBorderColor: quiet, taskTextColor: ink, taskTextOutsideColor: ink, taskTextLightColor: ink, taskTextDarkColor: ink,
      activeTaskBkgColor: page, activeTaskBorderColor: ink, doneTaskBkgColor: fill, doneTaskBorderColor: line,
      critBkgColor: page, critBorderColor: wrong, todayLineColor: wrong,
      ...Object.fromEntries(shares.concat(shares).flatMap((percent, index) => [
        [`pie${index + 1}`, share(percent)],
        [`cScale${index}`, lined(percent)], [`cScaleLabel${index}`, ink], [`cScalePeer${index}`, quiet], [`cScaleInv${index}`, quiet],
        [`git${index}`, lined(percent)], [`gitBranchLabel${index}`, ink],
      ])),
      pieStrokeColor: page, pieOuterStrokeColor: quiet, pieOuterStrokeWidth: "1px", pieOpacity: "1",
    },
  }
}

/** Mermaid writes a date under every line of a gantt chart, one over the next
    where there is no room for them: those that would not fit are left out. */
export function thinOutDates(frame: Element) {
  let taken = -Infinity
  for (const date of frame.querySelectorAll<SVGTextElement>(".grid .tick text")) {
    const { left, right } = date.getBoundingClientRect()
    if (left < taken + 4) date.style.visibility = "hidden"
    else taken = right
  }
}
