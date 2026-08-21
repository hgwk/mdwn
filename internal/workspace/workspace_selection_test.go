package workspace

import (
	"errors"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestSelectedWorkspaceIdentityRejectsReplacement(t *testing.T) {
	parent := resolvedTempDir(t)
	root := filepath.Join(parent, "notes")
	if err := os.Mkdir(root, 0o755); err != nil {
		t.Fatal(err)
	}
	inspected, err := NewService().InspectWorkspace(root)
	if err != nil || inspected.WorkspaceIdentity == "" {
		t.Fatalf("workspace identity was not captured: %#v %v", inspected, err)
	}
	if err = os.Rename(root, filepath.Join(parent, "notes-old")); err != nil {
		t.Fatal(err)
	}
	if err = os.Mkdir(root, 0o755); err != nil {
		t.Fatal(err)
	}
	_, err = NewService().OpenWorkspaceVerified(root, inspected.WorkspaceIdentity)
	if !errors.Is(err, ErrOpenedWorkspaceChanged) {
		t.Fatalf("replacement workspace passed activation: %v", err)
	}
	if strings.Contains(err.Error(), parent) {
		t.Fatalf("workspace activation leaked an absolute path: %v", err)
	}
}

func TestSelectedWorkspaceAllowsChangesWithinTheSameIdentity(t *testing.T) {
	root := resolvedTempDir(t)
	inspected, err := NewService().InspectWorkspace(root)
	if err != nil {
		t.Fatal(err)
	}
	if err = os.WriteFile(filepath.Join(root, "added.md"), []byte("added\n"), 0o644); err != nil {
		t.Fatal(err)
	}
	opened, err := NewService().OpenWorkspaceVerified(root, inspected.WorkspaceIdentity)
	if err != nil {
		t.Fatalf("same workspace identity was rejected: %v", err)
	}
	if len(opened.Workspace.Tree) != 1 || opened.Workspace.Tree[0].Name != "added.md" {
		t.Fatalf("activation did not rescan same workspace: %#v", opened.Workspace)
	}
}

func TestWorkspaceActivationFailsClosedWithoutExpectedIdentity(t *testing.T) {
	root := resolvedTempDir(t)
	_, err := NewService().OpenWorkspaceVerified(root, "")
	if !errors.Is(err, ErrOpenedWorkspaceChanged) {
		t.Fatalf("empty identity was accepted: %v", err)
	}
}

func TestFailedWorkspaceActivationDoesNotReplaceReceiver(t *testing.T) {
	activeRoot := resolvedTempDir(t)
	activePath := filepath.Join(activeRoot, "active.md")
	if err := os.WriteFile(activePath, []byte("active\n"), 0o644); err != nil {
		t.Fatal(err)
	}
	target := resolvedTempDir(t)
	inspected, err := NewService().InspectWorkspace(target)
	if err != nil {
		t.Fatal(err)
	}
	service := NewService()
	if _, err = service.Open(activeRoot); err != nil {
		t.Fatal(err)
	}
	if _, err = service.OpenWorkspaceVerified(target, inspected.WorkspaceIdentity+"wrong"); !errors.Is(err, ErrOpenedWorkspaceChanged) {
		t.Fatalf("mismatched activation succeeded: %v", err)
	}
	if _, err = service.Read(activePath); err != nil {
		t.Fatalf("failed activation replaced receiver: %v", err)
	}
}

func TestInspectWorkspaceDoesNotReplaceReceiver(t *testing.T) {
	active := resolvedTempDir(t)
	path := filepath.Join(active, "active.md")
	if err := os.WriteFile(path, []byte("active\n"), 0o644); err != nil {
		t.Fatal(err)
	}
	service := NewService()
	if _, err := service.Open(active); err != nil {
		t.Fatal(err)
	}
	if _, err := service.InspectWorkspace(resolvedTempDir(t)); err != nil {
		t.Fatal(err)
	}
	if _, err := service.Read(path); err != nil {
		t.Fatalf("inspection replaced active receiver: %v", err)
	}
}
