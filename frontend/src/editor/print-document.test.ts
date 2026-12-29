// @vitest-environment jsdom
import { EditorState } from "@codemirror/state"
import { EditorView } from "@codemirror/view"
import { afterEach, describe, expect, it, vi } from "vitest"

const PrintDocument = vi.fn<(title: string) => Promise<void>>()
vi.mock("../../wailsjs/go/main/App", () => ({ PrintDocument: (title: string) => PrintDocument(title) }))

/** Called as each diagram is drawn. */
const drawn = vi.fn<(code: string) => void>()
vi.mock("mermaid", () => {
  let theme = ""
  return { default: {
    initialize: (config: { themeVariables: { darkMode: boolean } }) => { theme = config.themeVariables.darkMode ? "dark" : "light" },
    render: async (_: string, code: string) => {
      drawn(code)
      return { svg: `<svg data-theme="${theme}">${code}</svg>` }
    },
  } }
})

const { printDocument } = await import("@/editor/print-document")

const location = { workspacePath: "/w", documentPath: "/w/a.md" }
/** What stood in the page when the system's dialog was asked for. */
async function printed(content: string) {
  let paper: HTMLElement | null = null
  PrintDocument.mockImplementationOnce(async () => {
    paper = document.querySelector<HTMLElement>(".mdwn-print")!.cloneNode(true) as HTMLElement
  })
  await printDocument({ content, title: "a.md", location })
  return paper! as HTMLElement
}
const lines = (paper: HTMLElement) => [...paper.querySelectorAll(".cm-line")].map((line) => line.textContent)

afterEach(() => {
  PrintDocument.mockReset()
  drawn.mockReset()
  document.body.replaceChildren()
  document.documentElement.className = ""
})

describe("printing a document", () => {
  it("draws every line as what it means, no caret's line among them", async () => {
    const paper = await printed("# Title\n\na **bold** word\n\nlast *line*")
    expect(lines(paper)).toEqual(["Title", "", "a bold word", "", "last line"])
    expect(PrintDocument).toHaveBeenCalledWith("a.md")
  })

  it("prints what is folded on screen, and a callout written folded", async () => {
    expect(lines(await printed("> [!NOTE]- Title\n> inside"))).toEqual(["Note Title", "inside"])
  })

  it("waits for mathematics to be drawn", async () => {
    const paper = await printed("$x^2$ and\n\n$$\ny\n$$\n\n| a |\n| - |\n| $z$ |")
    expect(paper.querySelectorAll(".katex").length).toBe(3)
  })

  it("waits for the languages inside HTML, as for a fence's", async () => {
    const paper = await printed("<script>\nconst answer = 42\n</script>")
    const line = [...paper.querySelectorAll(".cm-line")].find((each) => each.textContent === "const answer = 42")!
    expect(line.querySelector("span")?.textContent).toBe("const")
  })

  it("draws a diagram in light ink, whatever the theme", async () => {
    document.documentElement.className = "dark"
    const paper = await printed("```mermaid\ngraph TD\n```")
    expect(paper.querySelector("svg")?.getAttribute("data-theme")).toBe("light")
  })

  /** Each was measured in the page, and the page was laid out again for it with
      all of the document in it: 80 of them stopped the window for 22 seconds. */
  it("keeps the copy out of the page's layout as diagrams are drawn, but for one drawn to its width", async () => {
    const shown: [string, boolean][] = []
    drawn.mockImplementation((code) => { shown.push([code.slice(0, 5), document.querySelector<HTMLElement>(".mdwn-print")!.style.display !== "none"]) })
    const paper = await printed("```mermaid\ngantt\n```\n\n```mermaid\npie 1\n```\n\n```mermaid\npie 2\n```")
    expect(shown).toEqual([["pie 1", false], ["pie 2", false], ["gantt", true]])
    expect(paper.style.display).toBe("")
    expect([...paper.querySelectorAll("svg")].map((svg) => svg.textContent)).toEqual(["gantt", "pie 1", "pie 2"])
  })

  it("lets the window go on between one diagram and the next", async () => {
    let turns = 0
    const beat = setInterval(() => { turns += 1 }, 0)
    const seen: number[] = []
    drawn.mockImplementation(() => { seen.push(turns) })
    await printed(["a", "b", "c", "d"].map((name) => `\`\`\`mermaid\nflow ${name}\n\`\`\``).join("\n\n"))
    clearInterval(beat)
    expect(new Set(seen).size).toBe(4)
  })

  it("leaves the page as it was once the dialog has closed", async () => {
    const editor = new EditorView({ parent: document.body, state: EditorState.create({ doc: "one\ntwo", selection: { anchor: 5 } }) })
    const before = document.body.innerHTML
    await printed("# Title")
    expect(document.body.innerHTML).toBe(before)
    expect(editor.state.selection.main.head).toBe(5)
    editor.destroy()
  })

  /** Told that a page is being printed, CodeMirror draws all of its document,
      which is not what goes on the paper, and took longer than all the rest. */
  it("keeps the editor on screen from drawing its whole document for the print", async () => {
    const editor = new EditorView({ parent: document.body, state: EditorState.create({ doc: "one" }) })
    const { viewState } = editor as unknown as { viewState: { printing: boolean } }
    const told = () => { viewState.printing = true; return viewState.printing }
    let during: boolean | undefined
    PrintDocument.mockImplementationOnce(async () => { during = told() })
    await printDocument({ content: "a", title: "a.md", location })
    expect(during).toBe(false)
    expect(viewState.printing).toBe(false)
    expect(told()).toBe(true)
    PrintDocument.mockRejectedValueOnce(new Error("no window"))
    await printDocument({ content: "a", title: "a.md", location }).catch(() => {})
    expect(told()).toBe(true)
    editor.destroy()
  })

  it("takes the copy away when the dialog could not be opened, and says so", async () => {
    PrintDocument.mockRejectedValueOnce(new Error("no window"))
    await expect(printDocument({ content: "a", title: "a.md", location })).rejects.toThrow("no window")
    expect(document.querySelector(".mdwn-print")).toBeNull()
  })

  it("does not start again while the dialog is open", async () => {
    let close = () => {}
    PrintDocument.mockImplementationOnce(() => new Promise<void>((resolve) => { close = resolve }))
    const first = printDocument({ content: "a", title: "a.md", location })
    await vi.waitFor(() => expect(PrintDocument).toHaveBeenCalledOnce())
    await printDocument({ content: "b", title: "b.md", location })
    expect(document.querySelectorAll(".mdwn-print")).toHaveLength(1)
    close()
    await first
    expect(PrintDocument).toHaveBeenCalledOnce()
  })

  /** Off the screen CodeMirror draws only a window's height of a document.
      What lifts that for paper is its own, and not part of its published
      interface, so an upgrade that moves it has to fail here. */
  it("still finds the switch CodeMirror draws a whole document with", () => {
    const view = new EditorView({ parent: document.body }) as unknown as { viewState: { printing: unknown }, measure: unknown, destroy: () => void }
    expect(view.viewState.printing).toBe(false)
    expect(view.measure).toBeTypeOf("function")
    view.destroy()
  })
})
