//go:build darwin || linux

package workspace

import (
	"os"
	"path/filepath"
	"testing"
)

func TestCommittedSaveDoesNotFailWhenOldFileCleanupFails(t *testing.T) {
	root := resolvedTempDir(t)
	path := filepath.Join(root, "note.md")
	mustWrite(t, path, "before")
	directory, source, name, candidateInfo := preparedCommit(t, root, "after")
	defer directory.Close()
	defer source.file.Close()
	err := commitExistingSave(directory, name, "note.md", candidateInfo, func(displaced string) error {
		displacedPath := filepath.Join(root, displaced)
		if removeErr := os.Remove(displacedPath); removeErr != nil {
			return removeErr
		}
		if mkdirErr := os.Mkdir(displacedPath, 0o755); mkdirErr != nil {
			return mkdirErr
		}
		return os.WriteFile(filepath.Join(displacedPath, "keep"), []byte("old"), 0o644)
	})
	if err != nil {
		t.Fatalf("cleanup-only failure was reported as a content-save failure: %v", err)
	}
	assertFileContent(t, path, "after")
}

func TestDirectorySyncFailureHappensAfterContentCommit(t *testing.T) {
	root := resolvedTempDir(t)
	path := filepath.Join(root, "note.md")
	mustWrite(t, path, "before")
	directory, source, name, candidateInfo := preparedCommit(t, root, "after")
	defer source.file.Close()
	if err := commitExistingSave(directory, name, "note.md", candidateInfo, func(displaced string) error {
		return validateDisplacedSource(directory, displaced, source)
	}); err != nil {
		t.Fatal(err)
	}
	if err := directory.file.Close(); err != nil {
		t.Fatal(err)
	}
	if err := directory.sync(); err == nil {
		t.Fatal("sync on a closed directory unexpectedly succeeded")
	}
	assertFileContent(t, path, "after")
}

func preparedCommit(
	t *testing.T, root, content string,
) (*saveDirectory, *saveSource, string, os.FileInfo) {
	t.Helper()
	directory, err := openStableDirectory(root, ".")
	if err != nil {
		t.Fatal(err)
	}
	source, err := openSaveSource(directory, "note.md")
	if err != nil {
		t.Fatal(err)
	}
	candidate, name, err := writeSaveCandidate(directory, content, source)
	if err != nil {
		t.Fatal(err)
	}
	info, err := candidate.Stat()
	if err != nil {
		t.Fatal(err)
	}
	if err = candidate.Close(); err != nil {
		t.Fatal(err)
	}
	return directory, source, name, info
}
