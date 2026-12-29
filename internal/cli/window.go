package cli

import (
	"encoding/json"
	"errors"
	"fmt"
	"strings"

	"MDWN/internal/control"
)

func (env Environment) current(asJSON bool) error {
	answer, err := env.ask(control.Current)
	if err != nil {
		return env.notRunning(asJSON, err)
	}
	state := answer.State
	if state == nil {
		return errors.New("MDWN gave no answer that can be read")
	}
	if asJSON {
		return env.printJSON(state)
	}
	fmt.Fprintf(env.Stdout, "Folder: %s\n", orNone(state.Workspace))
	fmt.Fprintf(env.Stdout, "Document: %s\n", orNone(state.Document))
	if len(state.Comparing) == 2 {
		fmt.Fprintf(env.Stdout, "Comparing: %s\n      and: %s\n", visible(state.Comparing[0]), visible(state.Comparing[1]))
	}
	if state.Line > 0 {
		fmt.Fprintf(env.Stdout, "Line: %d\n", state.Line)
	}
	if state.SelectionStart > 0 {
		fmt.Fprintf(env.Stdout, "Selected: %s\n", lines(state.SelectionStart, state.SelectionEnd))
	}
	if len(state.Tabs) > 0 {
		fmt.Fprintf(env.Stdout, "Tabs: %d\n", len(state.Tabs))
	}
	for _, tab := range state.Tabs {
		mark := " "
		if tab.Active {
			mark = "*"
		}
		save := tab.Save
		if tab.Problem != "" {
			save += ": " + tab.Problem
		}
		fmt.Fprintf(env.Stdout, "%s %s (%s)\n", mark, visible(tab.Path), visible(save))
	}
	return nil
}

func (env Environment) selection(asJSON bool) error {
	answer, err := env.ask(control.Selection)
	if err != nil {
		return env.notRunning(asJSON, err)
	}
	selected := answer.Selection
	if selected == nil && asJSON {
		fmt.Fprintln(env.Stdout, `{"running": true, "selected": false}`)
		return errAlreadySaid
	}
	if selected == nil {
		return errors.New("nothing is selected in MDWN")
	}
	if asJSON {
		return env.printJSON(selected)
	}
	text := selected.Text
	if env.Terminal {
		text = visibleText(text)
	}
	fmt.Fprint(env.Stdout, text)
	if !strings.HasSuffix(text, "\n") {
		fmt.Fprintln(env.Stdout)
	}
	fmt.Fprintf(env.Stderr, "%s, %s\n", visible(selected.Path), lines(selected.StartLine, selected.EndLine))
	if selected.OtherVersion {
		fmt.Fprintln(env.Stderr, "This is another version of the document, not the one on disk.")
	}
	if selected.Unsaved {
		fmt.Fprintln(env.Stderr, "This document has edits that are not on disk yet, so its lines there may differ.")
	}
	return nil
}

// notRunning answers a JSON caller in JSON, since that is what it will read.
func (env Environment) notRunning(asJSON bool, err error) error {
	if !asJSON || !errors.Is(err, control.ErrNotRunning) {
		return err
	}
	fmt.Fprintln(env.Stdout, `{"running": false}`)
	return errAlreadySaid
}

func (env Environment) printJSON(value any) error {
	encoder := json.NewEncoder(env.Stdout)
	encoder.SetEscapeHTML(false)
	encoder.SetIndent("", "  ")
	return encoder.Encode(value)
}

func orNone(path string) string {
	if path == "" {
		return "none"
	}
	return visible(path)
}

func lines(start, end int) string {
	if start == end {
		return fmt.Sprintf("line %d", start)
	}
	return fmt.Sprintf("lines %d-%d", start, end)
}
