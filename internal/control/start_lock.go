package control

import (
	"errors"
	"os"
	"path/filepath"
	"time"
)

// HoldStart keeps other commands from starting the app until release is
// called: several run at once would each find none running and start their own.
func HoldStart(path string, wait time.Duration) (release func(), err error) {
	if err := os.MkdirAll(filepath.Dir(path), 0o700); err != nil {
		return nil, err
	}
	file, err := os.OpenFile(path+".start", os.O_CREATE|os.O_RDWR, 0o600)
	if err != nil {
		return nil, err
	}
	for deadline := time.Now().Add(wait); ; time.Sleep(50 * time.Millisecond) {
		if tryLock(file) == nil {
			return func() { _ = file.Close() }, nil
		}
		if time.Now().After(deadline) {
			_ = file.Close()
			return nil, errors.New("MDWN is being started and is not answering")
		}
	}
}
