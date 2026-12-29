//go:build !windows

package control

import (
	"errors"
	"net"
	"os"
	"path/filepath"
	"testing"
	"time"
)

// An app with more callers than it has taken yet refuses the next one just as
// a socket left by an app that is gone does. Taken for that, a second app was
// started beside it.
func TestAnAppThatIsBusyIsNotTakenForOneThatIsGone(t *testing.T) {
	path := socketPath(t)
	if err := os.MkdirAll(filepath.Dir(path), 0o700); err != nil {
		t.Fatal(err)
	}
	left, err := net.Listen("unix", path)
	if err != nil {
		t.Fatal(err)
	}
	left.(*net.UnixListener).SetUnlinkOnClose(false)
	_ = left.Close()
	if _, err := Dial(path, Request{Command: Current}); !errors.Is(err, ErrNotRunning) {
		t.Fatalf("a socket nobody holds: %v", err)
	}

	lock, err := os.OpenFile(path+".lock", os.O_CREATE|os.O_RDWR, 0o600)
	if err != nil {
		t.Fatal(err)
	}
	if err := tryLock(lock); err != nil {
		t.Fatal(err)
	}
	defer func(before time.Duration) { busyTime = before }(busyTime)
	busyTime = 200 * time.Millisecond
	if _, err := Dial(path, Request{Command: Current}); !errors.Is(err, ErrBusy) {
		t.Fatalf("a socket the app holds: %v", err)
	}

	busyTime = 3 * time.Second
	time.AfterFunc(100*time.Millisecond, func() {
		_ = os.Remove(path)
		if taking, err := net.Listen("unix", path); err == nil {
			t.Cleanup(func() { _ = taking.Close() })
		}
	})
	call, err := Dial(path, Request{Command: Current})
	if err != nil {
		t.Fatalf("the app took calls again: %v", err)
	}
	call.Close()
}

// Looking whether an app holds the lock takes it for a moment, which must not
// turn away an app starting just then.
func TestAnAppStartsWhileACommandLooks(t *testing.T) {
	path := socketPath(t)
	if err := os.MkdirAll(filepath.Dir(path), 0o700); err != nil {
		t.Fatal(err)
	}
	lock, err := os.OpenFile(path+".lock", os.O_CREATE|os.O_RDWR, 0o600)
	if err != nil {
		t.Fatal(err)
	}
	if err := tryLock(lock); err != nil {
		t.Fatal(err)
	}
	time.AfterFunc(30*time.Millisecond, func() { _ = lock.Close() })
	listen(t, path, NewDesk(func() {}))
}
