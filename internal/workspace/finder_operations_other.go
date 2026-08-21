//go:build !darwin

package workspace

import "errors"

func setFinderLabelStable(*Service, string, inspectedEntry, int) error {
	return errors.New("Finder colors are available only on macOS")
}

func setFinderIconStable(*Service, string, inspectedEntry, string) error {
	return errors.New("Finder icons are available only on macOS")
}

func setFolderEmojiIconStable(*Service, string, inspectedEntry, string) error {
	return errors.New("folder icons are available only on macOS")
}

func resetFinderIconStable(*Service, string, inspectedEntry) error {
	return errors.New("Finder icons are available only on macOS")
}
