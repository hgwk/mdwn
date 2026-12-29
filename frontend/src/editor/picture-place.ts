/**
 * Where a pasted picture is written: beside the document, or in the assets
 * folder there, which keeps a folder of many pictures to its documents. A
 * preference of the reader's, kept like the theme.
 */
export type PicturePlace = "beside" | "assets"

const storageKey = "mdwn.picture-place"

export function readPicturePlace(): PicturePlace {
  return localStorage.getItem(storageKey) === "assets" ? "assets" : "beside"
}

export function storePicturePlace(place: PicturePlace) {
  if (place === "beside") localStorage.removeItem(storageKey)
  else localStorage.setItem(storageKey, place)
}
