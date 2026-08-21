//go:build windows

package workspace

import (
	"os"
	"path/filepath"
	"testing"

	"golang.org/x/sys/windows"
)

// Windows uses the directory READONLY attribute for Explorer customisation; it
// does not deny child creation the way POSIX mode 0555 does.
func TestWindowsDirectoryReadOnlyAttributeIsNotASaveDenial(t *testing.T) {
	root := resolvedTempDir(t)
	path := filepath.Join(root, "note.md")
	if err := os.WriteFile(path, []byte("# note\n"), 0o644); err != nil {
		t.Fatal(err)
	}
	if err := os.Chmod(root, 0o555); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = os.Chmod(root, 0o755) })

	service := NewService()
	if _, err := service.Open(root); err != nil {
		t.Fatal(err)
	}
	document, err := service.Read(path)
	if err != nil {
		t.Fatal(err)
	}
	if document.ReadOnly {
		t.Fatal("a directory attribute that permits saves was reported read-only")
	}
	if _, err = service.Save(path, "# changed\n", document.Version, document.Identity); err != nil {
		t.Fatalf("the capability note disagreed with the real save: %v", err)
	}
}

func TestWindowsTransientCapabilityErrorsAreNotReadOnly(t *testing.T) {
	for name, err := range map[string]error{
		"full": windows.ERROR_DISK_FULL, "sharing": windows.ERROR_SHARING_VIOLATION,
	} {
		if got := windowsSaveCapability(err); got != saveCapabilityUnknown {
			t.Errorf("%s: transient error became capability %v", name, got)
		}
	}
	for name, err := range map[string]error{
		"permission": windows.ERROR_ACCESS_DENIED, "filesystem": windows.ERROR_WRITE_PROTECT,
	} {
		if got := windowsSaveCapability(err); got != saveCapabilityDenied {
			t.Errorf("%s: denial became capability %v", name, got)
		}
	}
}

func TestWindowsDocumentProbeRequestsReplaceFileRights(t *testing.T) {
	for name, right := range map[string]uint32{
		"read": windows.FILE_GENERIC_READ, "write": windows.FILE_GENERIC_WRITE, "delete": windows.DELETE,
	} {
		if windowsDocumentSaveAccess&right != right {
			t.Errorf("document capability probe omits ReplaceFileW %s right", name)
		}
	}
}

func TestWindowsDirectoryACLDenialIsReportedBeforeSave(t *testing.T) {
	root := resolvedTempDir(t)
	path := filepath.Join(root, "note.md")
	if err := os.WriteFile(path, []byte("# note\n"), 0o644); err != nil {
		t.Fatal(err)
	}
	original, err := windows.GetNamedSecurityInfo(root, windows.SE_FILE_OBJECT,
		windows.DACL_SECURITY_INFORMATION)
	if err != nil {
		t.Fatal(err)
	}
	originalDACL, _, err := original.DACL()
	if err != nil {
		t.Fatal(err)
	}
	control, _, err := original.Control()
	if err != nil {
		t.Fatal(err)
	}
	token, err := windows.OpenCurrentProcessToken()
	if err != nil {
		t.Fatal(err)
	}
	defer token.Close()
	user, err := token.GetTokenUser()
	if err != nil {
		t.Fatal(err)
	}
	trustee := windows.TRUSTEE{
		TrusteeForm: windows.TRUSTEE_IS_SID, TrusteeValue: windows.TrusteeValueFromSID(user.User.Sid),
	}
	dacl, err := windows.ACLFromEntries([]windows.EXPLICIT_ACCESS{
		{AccessPermissions: windowsFileAddFile, AccessMode: windows.DENY_ACCESS, Trustee: trustee},
		{AccessPermissions: windows.GENERIC_ALL, AccessMode: windows.GRANT_ACCESS, Trustee: trustee},
	}, nil)
	if err != nil {
		t.Fatal(err)
	}
	if err = windows.SetNamedSecurityInfo(root, windows.SE_FILE_OBJECT,
		windows.DACL_SECURITY_INFORMATION|windows.PROTECTED_DACL_SECURITY_INFORMATION,
		nil, nil, dacl, nil); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		flags := windows.SECURITY_INFORMATION(
			windows.DACL_SECURITY_INFORMATION | windows.UNPROTECTED_DACL_SECURITY_INFORMATION,
		)
		if control&windows.SE_DACL_PROTECTED != 0 {
			flags = windows.SECURITY_INFORMATION(
				windows.DACL_SECURITY_INFORMATION | windows.PROTECTED_DACL_SECURITY_INFORMATION,
			)
		}
		if restoreErr := windows.SetNamedSecurityInfo(root, windows.SE_FILE_OBJECT,
			flags, nil, nil, originalDACL, nil); restoreErr != nil {
			t.Errorf("restore directory ACL: %v", restoreErr)
		}
	})

	service := NewService()
	if _, err = service.Open(root); err != nil {
		t.Fatal(err)
	}
	document, err := service.Read(path)
	if err != nil {
		t.Fatal(err)
	}
	if !document.ReadOnly {
		t.Fatal("directory FILE_ADD_FILE denial was not reported")
	}
	if _, err = service.Save(path, "changed\n", document.Version, document.Identity); err == nil {
		t.Fatal("save succeeded despite directory FILE_ADD_FILE denial")
	}
}
