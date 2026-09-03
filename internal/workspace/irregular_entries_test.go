package workspace

import (
	"os"
	"path/filepath"
	"syscall"
	"testing"
	"time"
)

// A named pipe called pipe.md is a Markdown document by its name and nothing
// like one underneath. The scan opens every document it lists, to read its
// Finder label and check its identity, and opening a pipe waits for something to
// write to it - so a workspace with one in it never finished opening. Measured:
// Open blocked for the whole of a four second wait, and the test binary had to be
// killed at sixty. Not a wrong message: the app simply stops.
//
// Sockets and devices open the same way. What the scan lists has to be a real
// file or a real folder.
func TestAWorkspaceWithANamedPipeStillOpens(t *testing.T) {
	root := resolvedTempDir(t)
	if err := os.WriteFile(filepath.Join(root, "plain.md"), []byte("# p\n"), 0o644); err != nil {
		t.Fatal(err)
	}
	pipe := filepath.Join(root, "pipe.md")
	if err := syscall.Mkfifo(pipe, 0o644); err != nil {
		t.Skipf("this filesystem has no named pipes: %v", err)
	}
	unblockPipe(t, pipe)

	type opened struct {
		snapshot Snapshot
		err      error
	}
	done := make(chan opened, 1)
	go func() {
		snapshot, err := NewService().Open(root)
		done <- opened{snapshot, err}
	}()

	select {
	case got := <-done:
		if got.err != nil {
			t.Fatalf("open: %v", got.err)
		}
		if len(got.snapshot.Tree) != 1 || got.snapshot.Tree[0].Name != "plain.md" {
			t.Fatalf("the pipe should not be listed as a document: %+v", got.snapshot.Tree)
		}
		if got.snapshot.SkippedEntries != 1 {
			t.Fatalf("skipped entries: got %d, want 1", got.snapshot.SkippedEntries)
		}
	case <-time.After(5 * time.Second):
		t.Fatal("opening a workspace containing a named pipe blocked")
	}
}

// Reaching one by its path rather than through the tree - Open With from Finder
// hands MDWN a path it never listed.
func TestReadingANamedPipeIsRefusedRatherThanWaitedOn(t *testing.T) {
	root := resolvedTempDir(t)
	service := NewService()
	// Opened before the pipe exists, which is what this case is: a path handed
	// over that the scan never listed. It also keeps the setup off the one
	// syscall that can block - Open runs on this goroutine with no timeout
	// around it, so if the scan ever stopped skipping irregular entries this
	// line would hang the test binary until the whole package timed out,
	// burying the fast, clear failure the test above reports for the same
	// regression.
	if _, err := service.Open(root); err != nil {
		t.Fatal(err)
	}
	pipe := filepath.Join(root, "pipe.md")
	if err := syscall.Mkfifo(pipe, 0o644); err != nil {
		t.Skipf("this filesystem has no named pipes: %v", err)
	}
	unblockPipe(t, pipe)

	done := make(chan error, 1)
	go func() {
		_, err := service.Read(pipe)
		done <- err
	}()

	select {
	case err := <-done:
		if err == nil {
			t.Fatal("reading a named pipe should be refused")
		}
	case <-time.After(5 * time.Second):
		t.Fatal("reading a named pipe blocked")
	}
}

// A count the footer can state, kept apart from the symbolic links for the same
// reason those were: a pipe is not a link, and saying so would be wrong.
func TestAWorkspaceOfOrdinaryFilesSkipsNothing(t *testing.T) {
	root := resolvedTempDir(t)
	if err := os.WriteFile(filepath.Join(root, "plain.md"), []byte("# p\n"), 0o644); err != nil {
		t.Fatal(err)
	}

	snapshot, err := NewService().Open(root)
	if err != nil {
		t.Fatal(err)
	}
	if snapshot.SkippedEntries != 0 {
		t.Fatalf("skipped entries: got %d, want 0", snapshot.SkippedEntries)
	}
}

// A goroutine blocked opening a pipe sits in a syscall the runtime cannot
// interrupt, so the test binary cannot exit while one is waiting - measured, it
// was killed at its sixty second timeout. Opening the write end releases it.
func unblockPipe(t *testing.T, path string) {
	t.Helper()
	t.Cleanup(func() {
		writer, err := os.OpenFile(path, os.O_WRONLY|syscall.O_NONBLOCK, 0)
		if err == nil {
			_ = writer.Close()
		}
	})
}
