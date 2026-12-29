package workspace

import (
	"crypto/rand"
	"encoding/hex"
	"errors"
	"os"
	"path/filepath"
)

type saveDirectory struct {
	file   *os.File
	path   string
	guards []*os.File
}

type stableDirectoryOpenError struct {
	component string
	cause     error
}

func (e *stableDirectoryOpenError) Error() string { return e.cause.Error() }
func (e *stableDirectoryOpenError) Unwrap() error { return e.cause }

func (d *saveDirectory) Close() error {
	failures := []error{d.file.Close()}
	for index := len(d.guards) - 1; index >= 0; index-- {
		failures = append(failures, d.guards[index].Close())
	}
	return errors.Join(failures...)
}

func (s *Service) openPathDirectory(path string) (*saveDirectory, string, error) {
	relative, err := s.relativeWorkspacePath(path)
	if err != nil {
		return nil, "", err
	}
	opened, err := s.openRelativeWorkspaceDirectory(filepath.Dir(relative))
	return opened, filepath.Base(relative), err
}

func (s *Service) openWorkspaceDirectory(path string) (*saveDirectory, error) {
	relative, err := s.relativeWorkspacePath(path)
	if err != nil {
		return nil, err
	}
	return s.openRelativeWorkspaceDirectory(relative)
}

func (s *Service) relativeWorkspacePath(path string) (string, error) {
	if err := s.validateWorkspaceRoot(); err != nil {
		return "", err
	}
	relative, err := filepath.Rel(s.root, path)
	// The second layer refuses what the first does - see relativePathEscapes.
	if err != nil || relativePathEscapes(relative) {
		return "", errors.New("path is outside the workspace")
	}
	return relative, nil
}

func (s *Service) openRelativeWorkspaceDirectory(relative string) (*saveDirectory, error) {
	opened, err := openStableDirectoryAtIdentity(s.rootReal, relative, s.rootInfo)
	if err != nil {
		if errors.Is(err, errWorkspaceRootChanged) {
			return nil, workspaceReplacedRefusal(s.root)
		}
		// Recheck after the failed stable open so a nested path cannot hide that
		// the whole workspace disappeared between resolve and open.
		if rootErr := s.validateWorkspaceRoot(); rootErr != nil {
			return nil, rootErr
		}
		component := filepath.Base(relative)
		var componentErr *stableDirectoryOpenError
		if errors.As(err, &componentErr) {
			component = componentErr.component
		}
		if errors.Is(err, os.ErrNotExist) || isNotDirectoryError(err) {
			return nil, parentMissingRefusal(component)
		}
		if relative == "." {
			return nil, workspaceRefusal(err, s.root)
		}
		// Whatever asked. Every operation opens its way down through here, so
		// this cannot name one - see unexaminableRefusal.
		return nil, unexaminableRefusal(err, component)
	}
	if err := s.validateWorkspaceRoot(); err != nil {
		opened.Close()
		return nil, err
	}
	return opened, nil
}

// temporarySaveName names a file that is kept when a save is cut off.
func temporarySaveName() string { return ".mdwn-save-" + randomSaveSuffix() }

func randomSaveSuffix() string {
	var random [12]byte
	// Never fails: crypto/rand ends the program rather than return an error.
	_, _ = rand.Read(random[:])
	return hex.EncodeToString(random[:])
}
