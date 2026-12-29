package workspace

import (
	"errors"
	"fmt"
	"io"
	"path/filepath"
	"strings"
)

// imageTypes are the pictures a document may show, by extension, with the
// type they are served as. Only these: the editor asks for a file by the name
// a document wrote, and anything else a document names is not drawn.
var imageTypes = map[string]string{
	".apng": "image/apng",
	".avif": "image/avif",
	".bmp":  "image/bmp",
	".gif":  "image/gif",
	".jpeg": "image/jpeg",
	".jpg":  "image/jpeg",
	".png":  "image/png",
	".svg":  "image/svg+xml",
	".webp": "image/webp",
}

// maxImageBytes bounds what one picture in a document may cost to draw.
const maxImageBytes = 32 << 20

var errNotAnImage = errors.New("not an image this workspace shows")

// ReadImage returns a picture inside the workspace, named relative to its root
// with forward slashes, for the editor to draw where a document embeds it. It
// resolves the way every other operation does - inside the root, through no
// symbolic link, a real file - so a document cannot reach past its folder.
func (s *Service) ReadImage(relative string) ([]byte, string, error) {
	contentType, ok := imageTypes[strings.ToLower(filepath.Ext(relative))]
	if !ok {
		return nil, "", errNotAnImage
	}
	resolved, err := s.resolveWithinRoot(filepath.Join(s.root, filepath.FromSlash(relative)))
	if err != nil {
		return nil, "", err
	}
	directory, name, err := s.openPathDirectory(resolved)
	if err != nil {
		return nil, "", err
	}
	defer directory.Close()
	file, err := directory.openFile(name, false)
	if err != nil {
		return nil, "", err
	}
	defer file.Close()
	info, err := file.Stat()
	if err != nil {
		return nil, "", err
	}
	if info.Size() > maxImageBytes {
		return nil, "", fmt.Errorf("image is larger than %s", megabytes(maxImageBytes))
	}
	content, err := io.ReadAll(io.LimitReader(file, maxImageBytes+1))
	if err != nil {
		return nil, "", err
	}
	return content, contentType, nil
}
