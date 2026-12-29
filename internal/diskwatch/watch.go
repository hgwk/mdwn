// Package diskwatch tells the app that something inside a workspace folder
// changed on disk, so the screen can be brought back in step with it when it
// happens rather than by reading every open document every second and a half.
//
// It says only that something changed, never what: the app already knows how
// to compare what it shows with the disk, and doing that once per change is
// both cheaper than polling and simpler than trusting each platform's account
// of which paths moved, which differ and can drop events under load.
package diskwatch

import (
	"errors"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"time"
)

// settle is how long the watch waits after a change for the next one before
// telling. A program saving through a temporary file, or a folder copied in,
// is a burst of events that the reader sees as one change.
const settle = 150 * time.Millisecond

// Watcher watches one folder and everything inside it until it is closed.
type Watcher struct {
	root, real string
	signals    chan struct{}
	done       chan struct{}
	closing    sync.Once

	mu         sync.Mutex
	stopSource func()
	expected   map[string]*ownWrite // by path relative to the root
}

// ownWrite is a write of the app's own to one document.
type ownWrite struct {
	saving bool
	// missed is set when the document changed during the save: by the save, or
	// by another program.
	missed bool
	// What the save left on disk, and until when that is looked for.
	modified time.Time
	size     int64
	until    time.Time
}

// ownWindow is how long after a save an event for its document can still be of
// that save. The two land within a few hundred milliseconds; a second leaves
// room for a loaded host.
var ownWindow = time.Second

// saveCandidatePrefix names the file a save writes before exchanging it with
// the document. It is the app's own, hidden from the tree, and never worth
// telling.
const saveCandidatePrefix = ".mdwn-save-"

// Watch starts watching root and calls onChange, from a goroutine of its own,
// after each settled burst of changes inside it. onChange must not block on
// anything that might be waiting for Close.
func Watch(root string, onChange func()) (*Watcher, error) {
	return watch(root, onChange, drive{stat: os.Stat, start: startSource})
}

// drive is what the watch asks of the disk a folder is on. Either can take for
// ever on a share that has stopped answering.
type drive struct {
	stat  func(path string) (os.FileInfo, error)
	start func(root string, changed func(path string)) (func(), error)
}

func watch(root string, onChange func(), disk drive) (*Watcher, error) {
	real, err := filepath.EvalSymlinks(root)
	if err != nil {
		return nil, err
	}
	if info, err := os.Stat(real); err != nil {
		return nil, err
	} else if !info.IsDir() {
		return nil, errors.New("only a folder can be watched")
	}
	watcher := &Watcher{
		root: root, real: real, signals: make(chan struct{}, 1),
		done: make(chan struct{}), expected: map[string]*ownWrite{},
	}
	stopSource, err := disk.start(real, watcher.changed)
	if err != nil {
		return nil, err
	}
	watcher.stopSource = stopSource
	go watcher.tell(watcher.signals, onChange)
	go watcher.attend(disk)
	return watcher, nil
}

// ExpectWrite says the app is about to write the document at path, a path
// under the root as it was given to Watch. Each save rescanned the whole tree
// and sent all of it to the screen, once per autosave while the reader typed,
// to learn what the app already knew.
//
// What it returns is called when the save has ended, with the time and size of
// the file it left, or a zero time when it left none. A document that is then
// anything else on disk was written by another program, however soon after.
func (w *Watcher) ExpectWrite(path string) func(modified time.Time, size int64) {
	relative, err := filepath.Rel(w.root, path)
	if err != nil || relative == "." || strings.HasPrefix(relative, "..") {
		return func(time.Time, int64) {}
	}
	now, write := time.Now(), &ownWrite{saving: true}
	w.mu.Lock()
	defer w.mu.Unlock()
	for other, earlier := range w.expected {
		if !earlier.saving && now.After(earlier.until) {
			delete(w.expected, other)
		}
	}
	w.expected[relative] = write
	return func(modified time.Time, size int64) {
		w.mu.Lock()
		write.saving, write.modified, write.size, write.until = false, modified, size, time.Now().Add(ownWindow)
		missed := write.missed
		w.mu.Unlock()
		if missed {
			w.changed(filepath.Join(w.real, relative))
		}
	}
}

// changed is called by the source for each event, with the path it names when
// it names one. Anything not known to be the app's own is told.
func (w *Watcher) changed(path string) {
	if w.own(path) {
		return
	}
	select {
	case w.signals <- struct{}{}:
	default: // one is already waiting to be told
	}
}

func (w *Watcher) own(path string) bool {
	if path == "" {
		return false
	}
	relative, err := filepath.Rel(w.real, path)
	if err != nil || relative == "." || strings.HasPrefix(relative, "..") {
		return false
	}
	if strings.HasPrefix(filepath.Base(relative), saveCandidatePrefix) {
		return true
	}
	w.mu.Lock()
	write, expected := w.expected[relative]
	if !expected || !write.saving && time.Now().After(write.until) {
		w.mu.Unlock()
		return false
	}
	if write.saving {
		write.missed = true
		w.mu.Unlock()
		return true
	}
	modified, size := write.modified, write.size
	w.mu.Unlock()
	// Not under the lock: a drive can take for ever to answer.
	info, err := os.Lstat(path)
	return err == nil && info.ModTime().Equal(modified) && info.Size() == size
}

// Close stops the watch. Nothing is told once it returns, and closing again
// does nothing.
func (w *Watcher) Close() {
	w.closing.Do(func() {
		close(w.done)
		w.mu.Lock()
		stopSource := w.stopSource
		w.mu.Unlock()
		stopSource()
	})
}

// attendance is how often the folder itself is looked for.
const attendance = time.Second

// attend tells when the folder goes with the drive it is on, or comes back.
// No source says so, and the one on a drive that went is watching nothing.
func (w *Watcher) attend(disk drive) {
	ticker := time.NewTicker(attendance)
	defer ticker.Stop()
	here := true
	for {
		select {
		case <-w.done:
			return
		case <-ticker.C:
		}
		_, err := disk.stat(w.real)
		if here == (err == nil) {
			continue
		}
		if here = err == nil; here && !w.watchAgain(disk) {
			here = false
			continue
		}
		w.changed("")
	}
}

func (w *Watcher) watchAgain(disk drive) bool {
	// Not under the lock, which Close needs.
	stopSource, err := disk.start(w.real, w.changed)
	if err != nil {
		return false
	}
	w.mu.Lock()
	select {
	case <-w.done:
	default:
		stopSource, w.stopSource = w.stopSource, stopSource
	}
	w.mu.Unlock()
	// The one before or, when the watch was closed meanwhile, the new one.
	stopSource()
	return true
}

func (w *Watcher) tell(signals chan struct{}, onChange func()) {
	for {
		select {
		case <-w.done:
			return
		case <-signals:
		}
		if !w.settled(signals) {
			return
		}
		select {
		case <-w.done:
			return
		default:
			onChange()
		}
	}
}

// settled waits until a whole settle period passes with no further change,
// and reports false when the watch was closed meanwhile.
func (w *Watcher) settled(signals chan struct{}) bool {
	timer := time.NewTimer(settle)
	defer timer.Stop()
	for {
		select {
		case <-w.done:
			return false
		case <-signals:
			timer.Reset(settle)
		case <-timer.C:
			return true
		}
	}
}
