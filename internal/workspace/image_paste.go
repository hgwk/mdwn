package workspace

import (
	"errors"
	"fmt"
	"os"
	"strings"
	"time"
)

// SaveImage writes a picture pasted or dropped into a document as a new file
// beside that document, and returns the file's name for the document to embed.
// It never replaces a file: the name carries the moment of the paste, and a
// name already taken gets a number instead.
func (s *Service) SaveImage(documentPath, extension string, content []byte, at time.Time) (string, error) {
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
	stem := "pasted-image-" + at.Format("20060102-150405")
	for attempt := 1; attempt <= 100; attempt++ {
		name := stem + extension
		if attempt > 1 {
			name = fmt.Sprintf("%s-%d%s", stem, attempt, extension)
		}
		file, err := directory.createFile(name, 0o644)
		if errors.Is(err, os.ErrExist) {
			continue
		}
		if err != nil {
			return "", err
		}
		// On disk before the document that links to it can be: a crash after
		// the document's save must not leave it naming an empty file.
		_, writeErr := file.Write(content)
		syncErr := file.Sync()
		closeErr := file.Close()
		if err = errors.Join(writeErr, syncErr, closeErr); err != nil {
			_ = directory.remove(name)
			return "", err
		}
		_ = directory.sync()
		return name, nil
	}
	return "", errors.New("cannot find a free name for the pasted image")
}
