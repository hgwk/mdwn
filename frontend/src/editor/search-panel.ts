import { closeSearchPanel, findNext, findPrevious, getSearchQuery, replaceAll, replaceNext, search, SearchQuery, selectMatches, setSearchQuery } from "@codemirror/search"
import { EditorState, type Text } from "@codemirror/state"
import { EditorView, runScopeHandlers, type Panel, type ViewUpdate } from "@codemirror/view"

import { exactQuery, typedSearch } from "@/editor/search-query"
import { t } from "@/lib/i18n"

/**
 * The find panel: CodeMirror's fields and commands, with the number of matches
 * and which of them is selected, as every editor this is compared with says.
 * CodeMirror's own panel leaves that out because counting reads the whole
 * document; it is read here once typing pauses, not on every keystroke.
 */

/** How long after an edit the document is counted again. */
const pause = 100

interface Matches { doc: Text, query: SearchQuery, starts: number[], ends: number[] }

function element<K extends keyof HTMLElementTagNameMap>(tag: K, properties: object, ...children: (Node | string)[]): HTMLElementTagNameMap[K] {
  const made = Object.assign(document.createElement(tag), properties)
  made.append(...children)
  return made
}

class SearchPanel implements Panel {
  dom: HTMLElement
  private query: SearchQuery
  private matches: Matches | null = null
  private timer: ReturnType<typeof setTimeout> | undefined
  private readonly words = this.field("search", t("Find"))
  private readonly replacement = this.field("replace", t("Replace"))
  private readonly matchCase = this.option("case")
  private readonly regexp = this.option("re")
  private readonly wholeWord = this.option("word")
  private readonly count = element("span", { className: "cm-search-count", role: "status" })

  constructor(private readonly view: EditorView) {
    this.query = getSearchQuery(view.state)
    // How CodeMirror finds the field to focus when the panel is already open.
    this.words.setAttribute("main-field", "true")
    const button = (name: string, label: string, run: (view: EditorView) => boolean) =>
      element("button", { className: "cm-button", name, type: "button", onclick: () => run(view) }, label)
    const close = element("button", { name: "close", type: "button", ariaLabel: t("Close find"), onclick: () => closeSearchPanel(view) }, "×")
    this.dom = element("div", { className: "cm-search", onkeydown: (event: KeyboardEvent) => this.keydown(event) },
      this.words, this.count,
      button("next", t("Next"), findNext),
      button("prev", t("Previous"), findPrevious),
      button("select", t("Select all matches"), () => this.selectAll()),
      element("label", {}, this.matchCase, t("Match case")),
      element("label", {}, this.regexp, t("Regular expression")),
      element("label", {}, this.wholeWord, t("Whole words only")),
      ...(view.state.readOnly ? [] : [
        element("br", {}), this.replacement,
        button("replace", t("Replace"), replaceNext),
        button("replaceAll", t("Replace all"), replaceAll),
      ]),
      close,
    )
    this.show(this.query)
    this.recount()
  }

  /** Read as it is typed, not as each key is let go: Enter pressed before that,
      or after a paste from the menu, went looking for the words before. */
  private field(name: string, label: string) {
    const commit = () => this.commit()
    const field = element("input", { name, placeholder: label, ariaLabel: label, className: "cm-textfield", onchange: commit, oninput: commit })
    field.setAttribute("form", "")
    return field
  }

  private option(name: string) {
    const option = element("input", { type: "checkbox", name, onchange: () => this.commit() })
    option.setAttribute("form", "")
    return option
  }

  private commit() {
    const query = exactQuery({
      search: this.words.value, replace: this.replacement.value,
      caseSensitive: this.matchCase.checked, regexp: this.regexp.checked, wholeWord: this.wholeWord.checked,
    })
    if (query.eq(this.query)) return
    this.query = query
    this.view.dispatch({ effects: setSearchQuery.of(query) })
  }

  private keydown(event: KeyboardEvent) {
    if (runScopeHandlers(this.view, event, "search-panel")) return event.preventDefault()
    // By its code: an Enter that settles a syllable being composed has another.
    if (event.keyCode !== 13) return
    if (event.target === this.words) (event.shiftKey ? findPrevious : findNext)(this.view)
    else if (event.target === this.replacement) replaceNext(this.view)
    else return
    event.preventDefault()
  }

  /** CodeMirror selects a thousand at most and says nothing past that. The
      limit stays, because every key typed at that many carets is slow - 120ms
      at 1,000, 1.4s at 4,000 - and it is told instead. */
  private selectAll(): boolean {
    if (selectMatches(this.view)) return true
    this.recount()
    const found = this.matches?.starts.length ?? 0
    if (found) this.count.textContent = t("{count} matches, too many to select (1000 at most)", { count: found })
    return false
  }

  private show(query: SearchQuery) {
    this.words.value = typedSearch(query)
    this.replacement.value = query.replace
    this.matchCase.checked = query.caseSensitive
    this.regexp.checked = query.regexp
    this.wholeWord.checked = query.wholeWord
  }

  mount() { this.words.select() }

  update(update: ViewUpdate) {
    const query = getSearchQuery(update.state)
    const asked = getSearchQuery(update.startState) !== query
    if (asked && !query.eq(this.query)) {
      this.query = query
      this.show(query)
    }
    if (asked || update.docChanged) {
      clearTimeout(this.timer)
      this.timer = setTimeout(() => this.recount(), pause)
    } else if (update.selectionSet) this.report()
  }

  destroy() { clearTimeout(this.timer) }

  private recount() {
    clearTimeout(this.timer)
    const { state } = this.view
    const query = getSearchQuery(state)
    const starts: number[] = []
    const ends: number[] = []
    if (query.valid) {
      const cursor = query.getCursor(state)
      for (let next = cursor.next(); !next.done; next = cursor.next()) {
        starts.push(next.value.from)
        ends.push(next.value.to)
      }
    }
    this.matches = { doc: state.doc, query, starts, ends }
    this.report()
  }

  /** Nothing new is said while a count is still to come. */
  private report() {
    const { state } = this.view
    const { matches } = this
    if (!matches || matches.doc !== state.doc || matches.query !== getSearchQuery(state)) return
    this.count.textContent = said(matches, state)
  }
}

function said({ query, starts, ends }: Matches, state: EditorState): string {
  if (!query.search) return ""
  if (!query.valid) return t("Not a valid expression")
  if (!starts.length) return t("No matches")
  const { from, to } = state.selection.main
  const index = starts.indexOf(from)
  if (index >= 0 && ends[index] === to) return t("{index} of {count}", { index: index + 1, count: starts.length })
  return t(starts.length === 1 ? "1 match" : "{count} matches", { count: starts.length })
}

export const searchPanel = [
  search({ createPanel: (view) => new SearchPanel(view) }),
  // CodeMirror asks its own questions too - the words selected when the panel
  // opens - and those are to find the same matches as the ones typed here.
  EditorState.transactionFilter.of((transaction) => {
    const asked = transaction.effects.find((effect) => effect.is(setSearchQuery))
    if (!asked) return transaction
    const exact = exactQuery(asked.value)
    return exact.eq(asked.value) && exact.literal === asked.value.literal ? transaction : [transaction, { effects: setSearchQuery.of(exact) }]
  }),
  EditorView.theme({
    ".cm-search-count": { display: "inline-block", minWidth: "8em", marginInlineEnd: "8px", color: "var(--muted-foreground)", fontVariantNumeric: "tabular-nums" },
  }),
]
