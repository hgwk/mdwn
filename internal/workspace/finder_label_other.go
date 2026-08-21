//go:build !darwin

package workspace

import "errors"

func finderLabel(string) int { return 0 }

func writeFinderLabel(string, int) error {
	return errors.New("Finder colors are available only on macOS")
}

func writeFinderIcon(string, string) error {
	return errors.New("Finder icons are available only on macOS")
}

func writeFolderEmojiIcon(string, string) error {
	return errors.New("folder icons are available only on macOS")
}

func resetFinderIcon(string) error {
	return errors.New("Finder icons are available only on macOS")
}
