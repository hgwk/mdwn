package diskwatch

import (
	"io/fs"
	"os"
	"testing"
	"time"
)

// A share that has stopped answering holds whoever asks it anything. Closing
// the watch is part of opening another folder, which must not wait for it.
func TestClosesWhileTheDriveDoesNotAnswer(t *testing.T) {
	for _, hangs := range []string{"looking for the folder", "watching it again"} {
		t.Run(hangs, func(t *testing.T) {
			hung, answer := make(chan struct{}), make(chan struct{})
			hang := func() { close(hung); <-answer }
			looks, starts := 0, 0
			disk := drive{
				stat: func(string) (fs.FileInfo, error) {
					if looks++; hangs == "looking for the folder" {
						hang()
					} else if looks == 1 {
						return nil, os.ErrNotExist
					}
					return nil, nil
				},
				start: func(root string, changed func(string)) (func(), error) {
					if starts++; starts > 1 {
						hang()
					}
					return func() {}, nil
				},
			}
			watcher, err := watch(t.TempDir(), func() {}, disk)
			if err != nil {
				t.Fatal(err)
			}
			<-hung
			closed := make(chan struct{})
			go func() { watcher.Close(); close(closed) }()
			select {
			case <-closed:
			case <-time.After(2 * time.Second):
				t.Error("closing waited for the drive")
			}
			close(answer)
			<-closed
		})
	}
}
