import { linkHint, type LinkTarget } from "@/editor/link-references"
import type { DocumentLocation } from "@/editor/document-location"
import { pictureElement } from "@/editor/live-preview-blocks"
import { unescaped } from "@/editor/plain-text"

/** What the HTML written in a document is read by, in a sentence, in a table's
    cell and as a block of its own. */

/** A tag's attributes, by name. */
export function attributesOf(tag: string): Record<string, string | undefined> {
  const found: Record<string, string | undefined> = {}
  for (const [, name, double, single, bare] of tag.matchAll(/([a-z][\w-]*)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/gi)) {
    found[name.toLowerCase()] = unescaped(double ?? single ?? bare)
  }
  return found
}

/** An <img> as the app draws any picture: from the workspace or the web, by
    the app's own rules, and the size it asks for in pixels. */
export function htmlPicture(attributes: Record<string, string | undefined>, location: DocumentLocation | null): HTMLElement {
  const picture = pictureElement(attributes.src ?? "", attributes.alt ?? "", location)
  const image = picture.querySelector("img")
  for (const side of ["width", "height"] as const) {
    const size = /^\s*(\d+)(?:px)?\s*$/.exec(attributes[side] ?? "")
    if (image && size) image.style[side] = `${size[1]}px`
  }
  return picture
}

/** What an <a> points to, or null for one that only names a place. */
export function htmlLink({ href, title = "" }: Record<string, string | undefined>): LinkTarget | null {
  return href ? { href, title } : null
}

/** What a drawn link carries, for link-click.ts to follow it by. */
export const linkAttributes = (target: LinkTarget) => ({ title: linkHint(target), "data-href": target.href })
