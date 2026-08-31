// @vitest-environment jsdom
import { cleanup, render, waitFor } from "@testing-library/react"
import { afterEach, describe, expect, it } from "vitest"

import { MarkdownEditor } from "@/components/markdown-editor"

/** An image the preview cannot load left the reader with WebKit's stray broken
    glyph and some loose alt text, and said nothing about which of the several
    reasons applied. Measured in the app: a PNG sitting in a folder beside the
    document, a path with no file behind it, and a remote address all rendered
    identically, because a relative path resolves against the app's own origin
    rather than the document's folder. Marking the ones that failed lets them be
    drawn as what they are - a reference to an image that is not here. */
describe("an image the preview could not load", () => {
  afterEach(cleanup)

  const previewHost = async () => {
    const { container } = render(
      <MarkdownEditor documentSession={1} content="text" mode="formatted" onChange={() => {}} />,
    )
    return await waitFor(() => {
      const found = container.querySelector<HTMLElement>(".mdwn-preview-pane")
      if (!found) throw new Error("no preview host")
      return found
    })
  }

  it("is marked so it can be drawn as a missing image", async () => {
    const { container } = render(
      <MarkdownEditor documentSession={1} content="text" mode="formatted" onChange={() => {}} />,
    )
    const host = await waitFor(() => {
      const found = container.querySelector<HTMLElement>(".mdwn-preview-pane")
      if (!found) throw new Error("no preview host")
      return found
    })
    const image = document.createElement("img")
    image.setAttribute("alt", "a local dot")
    host.append(image)

    image.dispatchEvent(new Event("error"))

    expect(image.getAttribute("data-image-missing")).toBe("")
  })

  it("leaves an image that loaded alone", async () => {
    const { container } = render(
      <MarkdownEditor documentSession={1} content="text" mode="formatted" onChange={() => {}} />,
    )
    const host = await waitFor(() => {
      const found = container.querySelector<HTMLElement>(".mdwn-preview-pane")
      if (!found) throw new Error("no preview host")
      return found
    })
    const image = document.createElement("img")
    host.append(image)

    image.dispatchEvent(new Event("load"))

    expect(image.hasAttribute("data-image-missing")).toBe(false)
  })

  /** The stylesheet draws a failed image as a bordered placeholder and takes the
      alt text to be its label - "the alt text inside it is the label". A document
      is free to write ![](photo.png) with no alt at all, and then there is no
      label: measured in the app, that placeholder was a bordered empty box, and
      because alt="" means decorative, a screen reader was told nothing was there
      at all. The reference the document made is what identifies it. */
  it("labels one the document gave no alt text with the reference it made", async () => {
    const host = await previewHost()
    const image = document.createElement("img")
    image.setAttribute("src", "photos/holiday.png")
    host.append(image)

    image.dispatchEvent(new Event("error"))

    expect(image.getAttribute("alt")).toBe("photos/holiday.png")
  })

  /** The author's own words, when they wrote any. */
  it("leaves the alt text the document wrote alone", async () => {
    const host = await previewHost()
    const image = document.createElement("img")
    image.setAttribute("alt", "a diagram of the pipeline")
    image.setAttribute("src", "photos/holiday.png")
    host.append(image)

    image.dispatchEvent(new Event("error"))

    expect(image.getAttribute("alt")).toBe("a diagram of the pipeline")
  })

  /** Nothing to name it by, and still not silent. */
  it("says a missing image is missing when there is no reference either", async () => {
    const host = await previewHost()
    const image = document.createElement("img")
    host.append(image)

    image.dispatchEvent(new Event("error"))

    expect(image.getAttribute("alt")).toBe("Missing image")
  })
})
