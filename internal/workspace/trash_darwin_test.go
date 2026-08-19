//go:build darwin

package workspace

import "testing"

func TestSystemTrashSupportOnDarwin(t *testing.T) {
	support := NewService().TrashSupport()
	if !support.Supported || !support.Recoverable || support.Platform != "darwin" {
		t.Fatalf("unexpected macOS Trash support: %#v", support)
	}
}
