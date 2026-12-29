// Package recovery keeps copies of edits that could not be saved, so that a
// crash does not take the only copy of them.
//
// A copy is made only for an edit whose save was stopped, lives outside the
// reader's folders, and never writes to the document it was made from.
package recovery

import (
	"crypto/rand"
	"encoding/hex"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"sync"
	"syscall"
	"time"
)

const (
	extension     = ".recovery"
	damagedSuffix = ".damaged"
	temporaryName = "writing-*"
	// A write takes moments; one this old was cut off by a crash.
	abandonedAfter = time.Hour
)

var validID = regexp.MustCompile(`^[0-9a-f]{32}$`)

// Edit is the text that could not be saved and what it was an edit of. Version
// and Identity are the file's as the edit began from it, so that restoring it
// meets a file changed since as a conflict rather than writing over it.
type Edit struct {
	Path      string `json:"path"`
	Workspace string `json:"workspace"`
	Content   string `json:"content"`
	Version   string `json:"version"`
	Identity  string `json:"identity"`
	// Base is the text of that version, for putting the edit and a later change
	// on disk in one. Nil when it is not known, and when a copy already kept
	// has it.
	Base *string `json:"base,omitempty"`
	// Unopened is set for words typed for a document that could not be opened.
	// No document holds them, so quitting does not settle them.
	Unopened bool `json:"unopened,omitempty"`
}

type Copy struct {
	ID      string `json:"id"`
	SavedAt int64  `json:"savedAt"`
	Edit
}

type Listing struct {
	Copies []Copy `json:"copies"`
	// Damaged counts copies found unreadable for the first time. They are set
	// aside in Folder rather than deleted: part of the text may still be there.
	Damaged int `json:"damaged"`
	// Unreadable counts copies the disk would not give just now. They stay as they
	// are, to be offered when it will.
	Unreadable int    `json:"unreadable"`
	Folder     string `json:"folder"`
}

type Store struct {
	dir string
	mu  sync.Mutex
	// The copies written by this run, which quitting settles.
	mine     map[string]bool
	finished bool
	write    func(file *os.File, data []byte) error
}

func NewStore(dir string) *Store {
	return &Store{dir: dir, mine: map[string]bool{}, write: writeAndSync}
}

// DefaultFolder is where the copies live for this user.
func DefaultFolder() string {
	config, err := os.UserConfigDir()
	if err != nil {
		return ""
	}
	return filepath.Join(config, "MDWN", "Recovery")
}

// Keep writes the edit as the copy named id, or as a new one when id is empty,
// and returns its id. The copy before it stays whole until the new one is.
func (s *Store) Keep(id string, edit Edit) (string, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.finished {
		return "", errors.New("MDWN is quitting")
	}
	if id == "" {
		id = newID()
	}
	path, err := s.pathOf(id)
	if err != nil {
		return "", err
	}
	data, err := encode(edit, time.Now())
	if err != nil {
		return "", err
	}
	if err := s.replace(path, data); err != nil {
		return "", withoutPath(err)
	}
	s.keepBase(id, edit)
	if !edit.Unopened {
		s.mine[id] = true
	}
	return id, nil
}

func (s *Store) replace(path string, data []byte) error {
	if err := os.MkdirAll(s.dir, 0o700); err != nil {
		return err
	}
	if err := os.Chmod(s.dir, 0o700); err != nil {
		return err
	}
	// Created readable by the user alone.
	file, err := os.CreateTemp(s.dir, temporaryName)
	if err != nil {
		return err
	}
	err = s.write(file, data)
	if closeErr := file.Close(); err == nil {
		err = closeErr
	}
	if err == nil {
		err = os.Rename(file.Name(), path)
	}
	if err != nil {
		_ = os.Remove(file.Name())
	}
	return err
}

func writeAndSync(file *os.File, data []byte) error {
	if _, err := file.Write(data); err != nil {
		return err
	}
	return file.Sync()
}

// Remove deletes a copy. One already gone is what was asked for.
func (s *Store) Remove(id string) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	path, err := s.pathOf(id)
	if err != nil {
		return err
	}
	if err := os.Remove(path); err != nil && !errors.Is(err, os.ErrNotExist) {
		return withoutPath(err)
	}
	_ = os.Remove(s.basePath(id))
	delete(s.mine, id)
	return nil
}

// Finish removes what this run kept and keeps nothing more. Quitting reaches it
// only once every edit has been saved or discarded; a copy from an earlier run
// that has not been answered stays for the next one.
func (s *Store) Finish() {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.finished = true
	for id := range s.mine {
		if path, err := s.pathOf(id); err == nil {
			_ = os.Remove(path)
			_ = os.Remove(s.basePath(id))
		}
	}
}

// List returns every copy, newest first.
func (s *Store) List() (Listing, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	listing := Listing{Copies: []Copy{}, Folder: s.dir}
	if s.dir == "" {
		return listing, nil
	}
	entries, err := os.ReadDir(s.dir)
	if errors.Is(err, os.ErrNotExist) {
		return listing, nil
	}
	if err != nil {
		return listing, withoutPath(err)
	}
	for _, entry := range entries {
		path := filepath.Join(s.dir, entry.Name())
		if abandoned(entry) || s.leftBehind(entry) {
			_ = os.Remove(path)
			continue
		}
		id, isCopy := idOf(entry.Name())
		if !isCopy {
			continue
		}
		data, err := os.ReadFile(path)
		if errors.Is(err, os.ErrNotExist) {
			continue
		}
		if err != nil {
			listing.Unreadable++
			continue
		}
		copy, err := decode(data)
		if err != nil {
			listing.Damaged++
			_ = os.Rename(path, path+damagedSuffix)
			continue
		}
		copy.ID = id
		copy.Base = s.baseOf(id, copy)
		listing.Copies = append(listing.Copies, copy)
	}
	sort.SliceStable(listing.Copies, func(i, j int) bool {
		return listing.Copies[i].SavedAt > listing.Copies[j].SavedAt
	})
	return listing, nil
}

func abandoned(entry os.DirEntry) bool {
	matched, _ := filepath.Match(temporaryName, entry.Name())
	return matched && isOld(entry)
}

func isOld(entry os.DirEntry) bool {
	info, err := entry.Info()
	return err == nil && time.Since(info.ModTime()) > abandonedAfter
}

func (s *Store) pathOf(id string) (string, error) {
	if s.dir == "" {
		return "", errors.New("there is no folder to keep recovery copies in")
	}
	if !validID.MatchString(id) {
		return "", errors.New("that is not a recovery copy")
	}
	return filepath.Join(s.dir, id+extension), nil
}

func idOf(name string) (string, bool) {
	if filepath.Ext(name) != extension {
		return "", false
	}
	id := name[:len(name)-len(extension)]
	return id, validID.MatchString(id)
}

func newID() string {
	var id [16]byte
	// Never fails: crypto/rand ends the program rather than return an error.
	_, _ = rand.Read(id[:])
	return hex.EncodeToString(id[:])
}

// withoutPath keeps what went wrong and drops where, which means nothing to a
// reader who never chose this folder.
func withoutPath(err error) error {
	var errno syscall.Errno
	if errors.As(err, &errno) {
		return errno
	}
	var pathError *os.PathError
	if errors.As(err, &pathError) {
		return pathError.Err
	}
	return fmt.Errorf("recovery copy: %w", err)
}
