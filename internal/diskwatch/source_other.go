//go:build !darwin

package diskwatch

import (
	"errors"
	"io/fs"
	"path/filepath"

	"github.com/fsnotify/fsnotify"
)

// maxFolders bounds how many folders are watched one by one. Each costs an
// inotify watch on Linux, where the per-user limit is often 8192 and shared
// with every other program; past this the app keeps comparing on a timer.
const maxFolders = 4096

var errTooManyFolders = errors.New("the folder holds too many folders to watch")

// startSource uses fsnotify, which watches one folder at a time: every folder
// already inside root is added now, and each one made later as it appears.
func startSource(root string, changed func(path string)) (func(), error) {
	watcher, err := fsnotify.NewWatcher()
	if err != nil {
		return nil, err
	}
	folders := 0
	add := func(top string) error {
		return filepath.WalkDir(top, func(path string, entry fs.DirEntry, err error) error {
			if err != nil || !entry.IsDir() {
				// An unreadable folder is passed over, as the listing passes it.
				return nil
			}
			if folders++; folders > maxFolders {
				return errTooManyFolders
			}
			return watcher.Add(path)
		})
	}
	if err := add(root); err != nil {
		watcher.Close()
		return nil, err
	}
	go func() {
		for {
			select {
			case event, open := <-watcher.Events:
				if !open {
					return
				}
				if event.Has(fsnotify.Create) {
					// A folder made, or moved in, is watched from now on. One
					// that cannot be still shows when the folder is listed.
					_ = add(event.Name)
				}
				changed(event.Name)
			case _, open := <-watcher.Errors:
				if !open {
					return
				}
				// An overflowed queue lost events, so something may have changed.
				changed("")
			}
		}
	}()
	return func() { watcher.Close() }, nil
}
