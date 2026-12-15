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
	stopSource func()
	done       chan struct{}
	closing    sync.Once

	mu       sync.Mutex
	expected map[string]time.Time // relative path → until when its change is the app's own
}

// ownWindow is how long after the app says it is about to write a document a
// change to that document is taken as the app's own. The write and its event
// both land within a few hundred milliseconds; a second leaves room for a
// loaded host and little for another program's write to be mistaken for ours,
// which the frontend's slow check would still find.
var ownWindow = time.Second

// saveCandidatePrefix names the file a save writes before exchanging it with
// the document. It is the app's own, hidden from the tree, and never worth
// telling.
const saveCandidatePrefix = ".mdwn-save-"

// Watch starts watching root and calls onChange, from a goroutine of its own,
// after each settled burst of changes inside it. onChange must not block on
// anything that might be waiting for Close.
func Watch(root string, onChange func()) (*Watcher, error) {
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
		done: make(chan struct{}), expected: map[string]time.Time{},
	}
	stopSource, err := startSource(real, watcher.changed)
	if err != nil {
		return nil, err
	}
	watcher.stopSource = stopSource
	go watcher.tell(watcher.signals, onChange)
	return watcher, nil
}

// ExpectWrite says the app is about to write the document at path, a path
// under the root as it was given to Watch. Each save rescanned the whole tree
// and sent all of it to the screen, once per autosave while the reader typed,
// to learn what the app already knew.
func (w *Watcher) ExpectWrite(path string) {
	relative, err := filepath.Rel(w.root, path)
	if err != nil || relative == "." || strings.HasPrefix(relative, "..") {
		return
	}
	now := time.Now()
	w.mu.Lock()
	defer w.mu.Unlock()
	for other, until := range w.expected {
		if now.After(until) {
			delete(w.expected, other)
		}
	}
	w.expected[relative] = now.Add(ownWindow)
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
	defer w.mu.Unlock()
	until, expected := w.expected[relative]
	return expected && !time.Now().After(until)
}

// Close stops the watch. Nothing is told once it returns, and closing again
// does nothing.
func (w *Watcher) Close() {
	w.closing.Do(func() {
		close(w.done)
		w.stopSource()
	})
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
