package workspace

import (
	"errors"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"time"
)

type saveSource struct {
	file        *os.File
	info        os.FileInfo
	content     []byte
	metadataKey string
	readOnly    bool
}

// How long a save waits for another program to let go of the file. Long enough
// for a neighbouring editor's own save to finish, short enough that the
// interface does not appear to hang.
const lockWait = time.Second

func (s *Service) Save(path, content, expectedVersion string) (document Document, err error) {
	resolved, err := s.resolveMarkdown(path)
	if err != nil {
		return Document{}, err
	}
	defer func() {
		if err != nil {
			err = sanitizedSaveError(err, resolved)
		}
	}()
	directory, base, err := s.openPathDirectory(resolved)
	if err != nil {
		return Document{}, err
	}
	defer directory.Close()
	source, err := openSaveSource(directory, base)
	if err != nil && !errors.Is(err, os.ErrNotExist) {
		return Document{}, err
	}
	if source != nil {
		defer source.file.Close()
		// An empty expected version is the compare-and-create operation used to
		// restore a deleted document. Never let it replace a file recreated at
		// the same path between the missing check and this call.
		if expectedVersion == "" {
			return Document{}, ErrRecreated
		}
		if err = lockForSave(source.file); err != nil {
			return Document{}, err
		}
		defer unlockForSave(source.file)
		if expectedVersion != "" && versionOf(source.content) != expectedVersion {
			return Document{}, ErrConflict
		}
		if source.readOnly {
			return Document{}, ErrReadOnly
		}
	} else if expectedVersion != "" {
		return Document{}, ErrMissing
	}
	candidate, candidateName, err := writeSaveCandidate(directory, content, source)
	if err != nil {
		return Document{}, err
	}
	defer func() {
		if mayRemoveSaveCandidate(err) {
			_ = directory.remove(candidateName)
		}
	}()
	candidateInfo, err := candidate.Stat()
	if err != nil {
		return Document{}, err
	}
	if err = candidate.Close(); err != nil {
		return Document{}, err
	}
	if source == nil {
		err = commitNewSave(directory, candidateName, base, candidateInfo)
	} else {
		err = commitExistingSave(directory, candidateName, base, candidateInfo, func(displaced string) error {
			return validateDisplacedSource(directory, displaced, source)
		})
	}
	if err != nil {
		return Document{}, err
	}
	if err = directory.sync(); err != nil {
		return Document{}, err
	}
	return documentFrom(resolved, []byte(content)), nil
}

func openSaveSource(directory *saveDirectory, name string) (*saveSource, error) {
	file, err := directory.openFile(name, false)
	if err != nil {
		return nil, err
	}
	info, err := file.Stat()
	if err != nil {
		file.Close()
		return nil, err
	}
	content, err := io.ReadAll(file)
	if err != nil {
		file.Close()
		return nil, err
	}
	metadataKey, err := saveMetadataFingerprint(file)
	if err != nil {
		file.Close()
		return nil, err
	}
	return &saveSource{
		file: file, info: info, content: content, metadataKey: metadataKey,
		readOnly: documentIsReadOnly(directory, name, file, info),
	}, nil
}

func writeSaveCandidate(directory *saveDirectory, content string, source *saveSource) (*os.File, string, error) {
	file, name, err := directory.createCandidate(source != nil)
	if err != nil {
		return nil, "", err
	}
	ok := false
	defer func() {
		if !ok {
			file.Close()
			_ = directory.remove(name)
		}
	}()
	if _, err = file.WriteString(content); err != nil {
		return nil, "", err
	}
	if source != nil {
		if err = file.Chmod(source.info.Mode()); err != nil {
			return nil, "", err
		}
		if err = copySaveMetadata(source.file, file); err != nil {
			return nil, "", err
		}
	}
	if err = file.Sync(); err != nil {
		return nil, "", err
	}
	ok = true
	return file, name, nil
}

func validateDisplacedSource(directory *saveDirectory, name string, source *saveSource) error {
	current, err := openSaveSource(directory, name)
	if errors.Is(err, os.ErrNotExist) {
		return ErrMissing
	}
	if err != nil {
		return err
	}
	defer current.file.Close()
	if current.readOnly {
		return ErrReadOnly
	}
	if !os.SameFile(source.info, current.info) || versionOf(source.content) != versionOf(current.content) {
		return ErrConflict
	}
	if source.info.Mode() != current.info.Mode() || source.metadataKey != current.metadataKey {
		return ErrConflict
	}
	return nil
}

func sanitizedSaveError(err error, resolved string) error {
	// MDWN's absolute paths stay private, but the document has to be named: the
	// banner can be showing a failure that belongs to a document other than the
	// one on screen.
	name := filepath.Base(resolved)
	if errors.Is(err, errSaveRollback) {
		return fmt.Errorf("%q could not be restored after a failed save; recovery files were preserved in the same folder: %w",
			name, errSaveRollback)
	}
	// The workspace going away is not a fact about this document, and
	// workspaceRefusal has already named the folder that is gone. The fallback
	// below would replace that with "cannot be written here", blaming the
	// document for a location that no longer exists.
	if errors.Is(err, ErrWorkspaceMissing) {
		return err
	}
	for _, sentinel := range []error{ErrRecreated, ErrConflict, ErrMissing, ErrReadOnly, ErrLocked} {
		if errors.Is(err, sentinel) {
			return fmt.Errorf("%q %w", name, sentinel)
		}
	}
	return fmt.Errorf("%q cannot be written here", name)
}
