package workspace

import (
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"time"
)

// SaveImage writes a picture pasted or dropped into a document as a new file
// beside that document, or in the folder for pictures there, and returns the
// path from the document for it to embed.
// It never replaces a file: the name carries the moment of the paste, and a
// name already taken gets a number instead.
func (s *Service) SaveImage(documentPath, extension string, content []byte, at time.Time, inFolder bool) (string, error) {
	extension = strings.ToLower(extension)
	if _, ok := imageTypes[extension]; !ok {
		return "", errNotAnImage
	}
	if len(content) > maxImageBytes {
		return "", fmt.Errorf("image is larger than %s", megabytes(maxImageBytes))
	}
	path, err := s.resolveMarkdown(documentPath)
	if err != nil {
		return "", err
	}
	directory, _, err := s.openPathDirectory(path)
	if err != nil {
		return "", err
	}
	defer directory.Close()
	if err = directory.ensureStable(); err != nil {
		return "", err
	}
	written, link := directory, ""
	if inFolder {
		folder, name, err := s.openPictureFolder(filepath.Dir(path), directory)
		if err != nil {
			return "", err
		}
		defer folder.Close()
		if err = folder.ensureStable(); err != nil {
			return "", err
		}
		written, link = folder, name+"/"
	}
	stem := "pasted-image-" + at.Format("20060102-150405")
	for attempt := 1; attempt <= 100; attempt++ {
		name := stem + extension
		if attempt > 1 {
			name = fmt.Sprintf("%s-%d%s", stem, attempt, extension)
		}
		file, err := written.createFile(name, 0o644)
		if errors.Is(err, os.ErrExist) {
			continue
		}
		if err != nil {
			return "", pictureRefusal(err, filepath.Base(written.path))
		}
		// On disk before the document that links to it can be: a crash after
		// the document's save must not leave it naming an empty file.
		_, writeErr := file.Write(content)
		syncErr := file.Sync()
		closeErr := file.Close()
		if err = errors.Join(writeErr, syncErr, closeErr); err != nil {
			_ = written.remove(name)
			return "", err
		}
		_ = written.sync()
		return link + name, nil
	}
	return "", errors.New("cannot find a free name for the pasted image")
}
