package control

import (
	"strings"
	"testing"
)

func TestWordsAreOneLineThatCanBeSeen(t *testing.T) {
	for typed, want := range map[string]string{
		"3절만 봐 주세요":                        "3절만 봐 주세요",
		"  one\n\n two\tthree\u2028four ":  "one two three four",
		"\x1b[31mred\x1b[0m\x00\u009b":     "[31mred[0m",
		"ab\u202egnp.exe\u2066x\u200f":     "abgnp.exex",
		"zero\u200bwidth\ufeff \U000e0041": "zerowidth",
		"👩\u200d💻 <b>x</b> [y](z)":         "👩\u200d💻 <b>x</b> [y](z)",
		"مرحبا":                            "مرحبا",
	} {
		if got, err := Words("the note", typed, NoteLimit); err != nil || got != want {
			t.Errorf("%q became %q (%v), want %q", typed, got, err, want)
		}
	}
	for _, typed := range []string{"", " \n ", "\u202e\u200b", "\u200d", "\u0301", "\u3164\u115f\uffa0", "\u2800", strings.Repeat("가", NoteLimit+1)} {
		if got, err := Words("the note", typed, NoteLimit); err == nil {
			t.Errorf("%q was let through as %q", typed, got)
		}
	}
	if _, err := Words("the note", strings.Repeat("가", NoteLimit), NoteLimit); err != nil {
		t.Error(err)
	}
}

func TestTheAppReadsTheWordsAgain(t *testing.T) {
	desk := window(func(desk *Desk, asked Asked) {
		desk.Reply(asked.ID, Answer{Path: asked.Note + "|" + asked.From})
	})
	path := socketPath(t)
	listen(t, path, desk)
	for _, each := range []struct{ note, from, path, failure string }{
		{note: "a\nb", from: "x\u202ey", path: "a b|xy"},
		{from: "MDWN", path: "|"},
		{note: strings.Repeat("a", NoteLimit+1), failure: "the note is 301 characters long, and the most is 300"},
		{note: "a", from: strings.Repeat("n", 1000), failure: "the sender is 1000 characters long, and the most is 40"},
	} {
		got := ask(t, path, Request{Command: Open, Path: "/a.md", Note: each.note, From: each.from})
		if got.Path != each.path || got.Failure != each.failure {
			t.Errorf("%+v, want %+v", got, each)
		}
	}
}

func TestAnOpenNamesAWholePath(t *testing.T) {
	path := socketPath(t)
	listen(t, path, NewDesk(func() { t.Error("the window was asked") }))
	for _, request := range []Request{{Command: Open}, {Command: Open, Path: "a.md"}, {Command: Diff, Path: "/a.md", Other: "b.md"}} {
		if got := ask(t, path, request); got.Failure == "" {
			t.Errorf("%+v was taken", request)
		}
	}
}

func ask(t *testing.T, path string, request Request) Answer {
	t.Helper()
	call, err := Dial(path, request)
	if err != nil {
		t.Fatal(err)
	}
	defer call.Close()
	answer, err := call.Next()
	if err != nil {
		t.Fatal(err)
	}
	return answer
}
