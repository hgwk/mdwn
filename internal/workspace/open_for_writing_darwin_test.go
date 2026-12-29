package workspace

import (
	"bufio"
	"errors"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"
)

// holds has a real program open the document the way the redirection says, and
// returns what ends it: it writes "later" to a file it can write, and closes it.
func holds(t *testing.T, path, redirection, last string) (end func()) {
	t.Helper()
	program := exec.Command("/bin/bash", "-c", "exec 3"+redirection+`"$1"; echo ready; read; `+last, "bash", path)
	in, err := program.StdinPipe()
	if err != nil {
		t.Fatal(err)
	}
	out, err := program.StdoutPipe()
	if err != nil {
		t.Fatal(err)
	}
	if err := program.Start(); err != nil {
		t.Fatal(err)
	}
	ended := false
	end = func() {
		if !ended {
			ended = true
			_ = in.Close()
			_ = program.Wait()
		}
	}
	t.Cleanup(end)
	if said, err := bufio.NewReader(out).ReadString('\n'); err != nil || said != "ready\n" {
		t.Fatalf("the program said %q, %v", said, err)
	}
	return end
}

func openedForSave(t *testing.T) (*Service, Document) {
	t.Helper()
	path := filepath.Join(t.TempDir(), "note.md")
	if err := os.WriteFile(path, []byte("one\n"), 0o644); err != nil {
		t.Fatal(err)
	}
	service := NewService()
	if _, err := service.Open(filepath.Dir(path)); err != nil {
		t.Fatal(err)
	}
	document, err := service.Read(path)
	if err != nil {
		t.Fatal(err)
	}
	return service, document
}

func TestADocumentAProgramIsWritingIsNotReplaced(t *testing.T) {
	for _, redirection := range []string{">>", "<>"} {
		service, document := openedForSave(t)
		end := holds(t, document.Path, redirection, "echo later >&3")

		_, err := service.Save(document.Path, "mine\n", document.Version, document.Identity)
		if !errors.Is(err, ErrLocked) || err.Error() != `"note.md" is open in another program: "bash"` {
			t.Fatalf("%s: err = %v", redirection, err)
		}
		entries, _ := os.ReadDir(filepath.Dir(document.Path))
		if len(entries) != 1 {
			t.Fatalf("%s: the save left %v", redirection, entries)
		}
		end()
		if now, _ := os.ReadFile(document.Path); !strings.Contains(string(now), "later") {
			t.Fatalf("%s: what the program wrote after is not on disk: %q", redirection, now)
		}
		document, err = service.Read(document.Path)
		if err != nil {
			t.Fatal(err)
		}
		if _, err := service.Save(document.Path, "mine\n", document.Version, document.Identity); err != nil {
			t.Fatalf("%s: once it let go: %v", redirection, err)
		}
	}
}

// What a shell runs has the file open too, and "sleep" would tell nobody which
// program to look for.
func TestTheProgramNamedIsTheOneThatOpenedIt(t *testing.T) {
	_, document := openedForSave(t)
	holds(t, document.Path, `>>"$1"; sleep 30 & sleep .2; true `, "kill $!")
	info, err := os.Stat(document.Path)
	if err != nil {
		t.Fatal(err)
	}
	if program, open := openForWriting(info); !open || program != "bash" {
		t.Fatalf("program = %q, %v", program, open)
	}
}

func TestADocumentAProgramOnlyReadsIsSaved(t *testing.T) {
	service, document := openedForSave(t)
	holds(t, document.Path, "<", "true")
	if _, err := service.Save(document.Path, "mine\n", document.Version, document.Identity); err != nil {
		t.Fatal(err)
	}
}

func TestAnotherDocumentBeingWrittenHoldsNothingUp(t *testing.T) {
	service, document := openedForSave(t)
	other := filepath.Join(filepath.Dir(document.Path), "other.md")
	holds(t, other, ">>", "true")
	if _, err := service.Save(document.Path, "mine\n", document.Version, document.Identity); err != nil {
		t.Fatal(err)
	}
}

func BenchmarkOpenForWriting(b *testing.B) {
	info, err := os.Stat("save.go")
	if err != nil {
		b.Fatal(err)
	}
	for b.Loop() {
		openForWriting(info)
	}
}
