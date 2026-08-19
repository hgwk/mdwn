//go:build !darwin

package workspace

import "testing"

func TestSystemTrashIsExplicitlyUnsupportedOutsideDarwin(t *testing.T) {
	support := NewService().TrashSupport()
	if support.Supported || support.Recoverable || support.Reason == "" {
		t.Fatalf("unexpected system Trash support: %#v", support)
	}
	if err := moveToSystemTrash("unused"); err == nil {
		t.Fatal("expected unsupported system Trash call to fail")
	}
}
