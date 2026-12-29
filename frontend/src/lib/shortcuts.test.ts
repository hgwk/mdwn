import { describe, expect, it } from "vitest"

import { commandForKey, shortcutKeys, shortcuts } from "@/lib/shortcuts"

function press(key: string, modifiers: { meta?: boolean; ctrl?: boolean; shift?: boolean; alt?: boolean; repeat?: boolean } = {}) {
  return {
    key,
    metaKey: Boolean(modifiers.meta),
    ctrlKey: Boolean(modifiers.ctrl),
    shiftKey: Boolean(modifiers.shift),
    altKey: Boolean(modifiers.alt),
    repeat: Boolean(modifiers.repeat),
  }
}

/** The window listener accepted metaKey OR ctrlKey on every platform, which
    claims a chord on each that belongs to somebody else. On macOS Ctrl+N and
    Ctrl+O are the system's own caret movements inside a text view, so pressing
    them in the editor opened a dialog and preventDefault swallowed the movement.
    On Windows the Meta key is the Windows key, and Win+N is an OS shortcut. Only
    the platform's own modifier should count. */
describe("the shortcut table", () => {
  it("takes Meta and refuses Ctrl on a Mac", () => {
    expect(commandForKey(press("n", { meta: true }), true)).toBe("new-document")
    expect(commandForKey(press("n", { ctrl: true }), true)).toBeNull()
    expect(commandForKey(press("o", { ctrl: true }), true)).toBeNull()
  })

  it("takes Ctrl and refuses Meta off a Mac", () => {
    expect(commandForKey(press("n", { ctrl: true }), false)).toBe("new-document")
    expect(commandForKey(press("n", { meta: true }), false)).toBeNull()
  })

  it("keeps a shifted chord distinct from its unshifted one", () => {
    expect(commandForKey(press("n", { meta: true }), true)).toBe("new-document")
    expect(commandForKey(press("n", { meta: true, shift: true }), true)).toBe("new-folder")
    expect(commandForKey(press("d", { meta: true }), true)).toBeNull()
    expect(commandForKey(press("d", { meta: true, shift: true }), true)).toBe("duplicate-document")
  })

  /** Save used to fire for Shift+Meta+S as well, because only the letter was
      matched. A chord the app never advertised should not be claimed. */
  it("does not answer a chord it does not list", () => {
    expect(commandForKey(press("s", { meta: true }), true)).toBe("save")
    expect(commandForKey(press("s", { meta: true, shift: true }), true)).toBeNull()
    expect(commandForKey(press("w", { meta: true, shift: true }), true)).toBeNull()
  })

  it("reopens a closed tab on the chord browsers give it", () => {
    expect(commandForKey(press("t", { meta: true, shift: true }), true)).toBe("reopen-closed-tab")
  })

  /** Option+O types "\u00f8" on a Mac, and AltGr+O a letter on some others. */
  it("opens recent folders on Option+Command+O by where the key is", () => {
    expect(commandForKey({ ...press("\u00f8", { meta: true, alt: true }), code: "KeyO" }, true)).toBe("open-recent")
    expect(commandForKey({ ...press("\u00ab", { meta: true, alt: true }), code: "Backslash" }, true)).toBe("toggle-outline")
    expect(commandForKey({ ...press("\u00f3", { ctrl: true, alt: true }), code: "KeyO" }, false)).toBeNull()
  })

  /** The native menu takes its keys before the page is given them, dimmed or
      not: with Copy Reference on Option+Command+C, that key did nothing at all in
      the search window, whose Match Case it is. */
  it("leaves the search window its own keys", () => {
    for (const code of ["KeyC", "KeyW"]) {
      expect(commandForKey({ ...press("x", { meta: true, alt: true }), code }, true)).toBeNull()
    }
    expect(commandForKey({ ...press("\u00c7", { meta: true, alt: true, shift: true }), code: "KeyC" }, true)).toBe("copy-reference")
  })

  it("ignores a key with no modifier at all", () => {
    expect(commandForKey(press("n"), true)).toBeNull()
    expect(commandForKey(press("s"), false)).toBeNull()
  })

  it("does not claim Alt combinations or repeated toggle keys", () => {
    expect(commandForKey(press("s", { meta: true, alt: true }), true)).toBeNull()
    expect(commandForKey(press("s", { ctrl: true, alt: true }), false)).toBeNull()
    expect(commandForKey(press("\\", { meta: true, repeat: true }), true)).toBeNull()
    expect(commandForKey(press("m", { ctrl: true, shift: true, repeat: true }), false)).toBeNull()
  })

  /** The guide used to be a second hardcoded list beside the matcher, so a key
      could be changed in one and not the other. Both now read this table. */
  it("labels every command it can match, and matches every command it labels", () => {
    for (const entry of shortcuts.filter((shortcut) => shortcut.key)) {
      // The key as the browser names it: the manifest says "left" where the
      // event says "ArrowLeft".
      const key = { left: "ArrowLeft", right: "ArrowRight", up: "ArrowUp", down: "ArrowDown" }[entry.key] ?? entry.key
      const event = press(key, { meta: true, shift: entry.shift, alt: entry.alt, ctrl: false })
      expect(commandForKey(event, true)).toBe(entry.command)
      expect(shortcutKeys(entry, true)).toContain("⌘")
      if (entry.shift) expect(shortcutKeys(entry, true)).toContain("⇧")
      if (entry.alt) expect(shortcutKeys(entry, true)).toContain("⌥")
    }
  })

  it("writes the modifier the reader actually has to press", () => {
    const save = shortcuts.find((entry) => entry.command === "save")!
    expect(shortcutKeys(save, true)).toBe("⌘S")
    expect(shortcutKeys(save, false)).toBe("Ctrl+S")
  })
})

/** Shift turns "]" into "}" on a US layout, and into other characters on
    others, so the tab chords are read by where the key is. */
describe("the tab chords", () => {
  it("go back and forward on Cmd+Option+Left and Right, and not without Option", () => {
    expect(commandForKey(press("ArrowLeft", { meta: true, alt: true }), true)).toBe("go-back")
    expect(commandForKey(press("ArrowRight", { meta: true, alt: true }), true)).toBe("go-forward")
    expect(commandForKey(press("ArrowLeft", { meta: true }), true)).toBeNull()
  })

  it("answer Cmd+Shift+] and Cmd+Shift+[ whatever the bracket types", () => {
    expect(commandForKey({ ...press("}", { meta: true, shift: true }), code: "BracketRight" }, true)).toBe("next-tab")
    expect(commandForKey({ ...press("{", { meta: true, shift: true }), code: "BracketLeft" }, true)).toBe("previous-tab")
    expect(commandForKey({ ...press("]", { meta: true }), code: "BracketRight" }, true)).toBeNull()
  })
})

describe("zoom in", () => {
  it("answers Cmd+= and Cmd++ however = is reached", () => {
    expect(commandForKey(press("=", { meta: true }), true)).toBe("zoom-in")
    expect(commandForKey(press("+", { meta: true, shift: true }), true)).toBe("zoom-in")
    expect(commandForKey(press("=", { meta: true, shift: true }), true)).toBe("zoom-in")
  })
})
