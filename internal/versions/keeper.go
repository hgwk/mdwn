// Package versions keeps what a document held before a save, in the store macOS
// has for past versions of files. That store follows a document that is renamed
// or replaced, and nothing is written beside the document.
package versions

import (
	"crypto/sha256"
	"errors"
	"os"
	"sync"
	"time"
)

// between is how long the reader's own saves go on before another version is
// kept. They come every few seconds, and nobody wants each.
const between = 10 * time.Minute

// ErrUnavailable is for a volume or a system that keeps no versions.
var ErrUnavailable = errors.New("past versions cannot be kept here")

// Version is a text a document had.
type Version struct {
	ID string `json:"id"`
	// ModifiedAt is when that text was written, in milliseconds.
	ModifiedAt int64 `json:"modifiedAt"`

	// kept is when MDWN kept it, and zero for one another app did.
	kept time.Time
	file string
}

type lastSave struct {
	wrote [sha256.Size]byte
	kept  time.Time
}

// Keeper decides which of the texts that saves replace are kept.
type Keeper struct {
	mu    sync.Mutex
	saves map[string]lastSave
	// storing is held while the store is written, which goes on after the save.
	storing sync.Mutex
	pending sync.WaitGroup
	now     func() time.Time
	store   func(path string, content []byte, modified, at time.Time) error
}

func NewKeeper() *Keeper {
	return &Keeper{saves: map[string]lastSave{}, now: time.Now, store: storeAndThin}
}

// Replaced is told of each save: what the document held, when that was written,
// and what it holds now. It returns at once, and a version that cannot be kept
// is no reason to say anything about a save that worked.
func (k *Keeper) Replaced(path string, before []byte, modified time.Time, after []byte) {
	if !k.wanted(path, before, after) {
		return
	}
	at := k.now()
	k.pending.Go(func() {
		k.storing.Lock()
		defer k.storing.Unlock()
		_ = k.store(path, before, modified, at)
	})
}

// wanted keeps a text this app did not write itself every time: another program
// wrote it, or an earlier run did.
func (k *Keeper) wanted(path string, before, after []byte) bool {
	k.mu.Lock()
	defer k.mu.Unlock()
	last := k.saves[path]
	own := last.wrote == sha256.Sum256(before)
	now := k.now()
	keep := len(before) > 0 && string(before) != string(after) && (!own || now.Sub(last.kept) >= between)
	// A document just begun has nothing worth keeping for a while either.
	if keep || len(before) == 0 {
		last.kept = now
	}
	last.wrote = sha256.Sum256(after)
	k.saves[path] = last
	return keep
}

// Keep keeps a text now, and says when it could not.
func (k *Keeper) Keep(path string, content []byte, modified time.Time) error {
	k.storing.Lock()
	defer k.storing.Unlock()
	return k.store(path, content, modified, k.now())
}

// Finish waits for what is still being kept, for as long as a quit can.
func (k *Keeper) Finish(patience time.Duration) {
	done := make(chan struct{})
	go func() { k.pending.Wait(); close(done) }()
	select {
	case <-done:
	case <-time.After(patience):
	}
}

func storeAndThin(path string, content []byte, modified, at time.Time) error {
	// Written apart, readable by nobody else, and copied from there by the system.
	file, err := os.CreateTemp("", "mdwn-version-*.md")
	if err != nil {
		return err
	}
	defer os.Remove(file.Name())
	_, err = file.Write(content)
	if err = errors.Join(err, file.Close()); err != nil {
		return err
	}
	if err = os.Chtimes(file.Name(), modified, modified); err != nil {
		return err
	}
	if err = add(path, file.Name(), at); err != nil {
		return err
	}
	if all, err := list(path); err == nil {
		for _, old := range stale(all, at) {
			_ = remove(path, old.ID)
		}
	}
	return nil
}
