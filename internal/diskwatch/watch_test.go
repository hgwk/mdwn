package diskwatch

import (
	"os"
	"path/filepath"
	"sync/atomic"
	"testing"
	"time"
)

// How long a test waits for a change to be told before calling it lost. The
// watch itself settles in well under a second; the margin is for a loaded host.
const told = 5 * time.Second

func watched(t *testing.T) (string, chan struct{}, *Watcher) {
	t.Helper()
	root, err := filepath.EvalSymlinks(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	if err := os.Mkdir(filepath.Join(root, "notes"), 0o755); err != nil {
		t.Fatal(err)
	}
	changes := make(chan struct{}, 64)
	watcher, err := Watch(root, func() { changes <- struct{}{} })
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(watcher.Close)
	// FSEvents starts reporting a moment after the stream is created; a write
	// made before then belongs to no stream at all.
	time.Sleep(200 * time.Millisecond)
	return root, changes, watcher
}

func expectChange(t *testing.T, changes chan struct{}, what string) {
	t.Helper()
	select {
	case <-changes:
	case <-time.After(told):
		t.Fatalf("%s was not told", what)
	}
}

func TestAChangedFileIsTold(t *testing.T) {
	root, changes, _ := watched(t)

	if err := os.WriteFile(filepath.Join(root, "a.md"), []byte("new"), 0o644); err != nil {
		t.Fatal(err)
	}

	expectChange(t, changes, "a file written in the folder")
}

func TestAFileInASubfolderIsTold(t *testing.T) {
	root, changes, _ := watched(t)

	if err := os.WriteFile(filepath.Join(root, "notes", "b.md"), []byte("new"), 0o644); err != nil {
		t.Fatal(err)
	}

	expectChange(t, changes, "a file written in a subfolder")
}

// A folder made after the watch began is watched too, on the platforms where
// each folder has to be added by hand.
func TestAFileInAFolderMadeLaterIsTold(t *testing.T) {
	root, changes, _ := watched(t)
	later := filepath.Join(root, "later")
	if err := os.Mkdir(later, 0o755); err != nil {
		t.Fatal(err)
	}
	expectChange(t, changes, "a folder made")
	time.Sleep(300 * time.Millisecond)
	drain(changes)

	if err := os.WriteFile(filepath.Join(later, "c.md"), []byte("new"), 0o644); err != nil {
		t.Fatal(err)
	}

	expectChange(t, changes, "a file written in a folder made after the watch began")
}

// A program that saves by writing a dozen times is one change to the reader,
// not a dozen rereads.
func TestABurstOfWritesIsToldOnce(t *testing.T) {
	root, _, _ := watched(t)
	var count atomic.Int32
	second, err := Watch(root, func() { count.Add(1) })
	if err != nil {
		t.Fatal(err)
	}
	defer second.Close()
	time.Sleep(200 * time.Millisecond)

	for i := 0; i < 20; i++ {
		if err := os.WriteFile(filepath.Join(root, "a.md"), []byte{byte(i)}, 0o644); err != nil {
			t.Fatal(err)
		}
	}
	// A busy machine can take longer than a second to say the first.
	for deadline := time.Now().Add(10 * time.Second); count.Load() == 0 && time.Now().Before(deadline); {
		time.Sleep(20 * time.Millisecond)
	}
	time.Sleep(time.Second)

	if got := count.Load(); got < 1 || got > 3 {
		t.Fatalf("twenty quick writes were told %d times", got)
	}
}

func TestNothingIsToldAfterClose(t *testing.T) {
	root, changes, watcher := watched(t)

	watcher.Close()
	drain(changes)
	if err := os.WriteFile(filepath.Join(root, "a.md"), []byte("new"), 0o644); err != nil {
		t.Fatal(err)
	}

	select {
	case <-changes:
		t.Fatal("a closed watch still told a change")
	case <-time.After(time.Second):
	}
	watcher.Close() // a second close is harmless
}

func TestAFolderThatIsNotThereCannotBeWatched(t *testing.T) {
	if _, err := Watch(filepath.Join(t.TempDir(), "gone"), func() {}); err == nil {
		t.Fatal("a missing folder was watched")
	}
}

func drain(changes chan struct{}) {
	for {
		select {
		case <-changes:
		default:
			return
		}
	}
}
