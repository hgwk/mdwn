package workspace

import (
	"errors"
	"fmt"
	"os"
	"path/filepath"
)

// pictureFolder is the one folder beside a document that pasted pictures can go
// in, when the reader asks for that instead of the document's own folder.
const pictureFolder = "assets"

// openPictureFolder opens the folder for pictures in the one a document is in,
// making it the first time, and returns it with its name as listed. Whatever is
// in its place is left alone and told: a picture put somewhere else instead
// would be one the reader does not find.
func (s *Service) openPictureFolder(parentPath string, parent *saveDirectory) (*saveDirectory, string, error) {
	listed, err := folderAsListed(parentPath, pictureFolder)
	if err != nil {
		return nil, "", entryRefusal(err, pictureFolder)
	}
	if listed == "" {
		listed = pictureFolder
		if _, err := createDirectoryAt(parent, listed, 0o755); err != nil && !errors.Is(err, os.ErrExist) {
			return nil, "", entryRefusal(err, listed)
		}
	}
	path := filepath.Join(parentPath, listed)
	info, err := os.Lstat(path)
	switch {
	case err != nil:
		return nil, "", entryRefusal(err, listed)
	case info.Mode()&os.ModeSymlink != 0:
		return nil, "", fmt.Errorf("%q is a symbolic link, which MDWN does not follow", listed)
	case !info.IsDir():
		return nil, "", fmt.Errorf("%q is a file, so there can be no folder of that name", listed)
	}
	opened, err := s.openWorkspaceDirectory(path)
	return opened, listed, err
}
