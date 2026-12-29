package workspace

import (
	"errors"
	"io"
	"os"
)

type saveSource struct {
	file        *os.File
	info        os.FileInfo
	content     []byte
	metadataKey string
	readOnly    bool
	identity    string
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
	inspected, identityErr := inspectOpenFile(file, false)
	if identityErr != nil {
		inspected = inspectedEntry{}
	}
	return &saveSource{
		file: file, info: info, content: content, metadataKey: metadataKey,
		readOnly: documentIsReadOnly(directory, name, file, info), identity: inspected.identity,
	}, nil
}

func writeSaveCandidate(directory *saveDirectory, content string, source *saveSource) (*os.File, string, error) {
	file, name, err := directory.createCandidate(source != nil)
	if err != nil {
		if errors.Is(err, errMutationApplied) && name != "" {
			_ = directory.remove(name)
		}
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
