//go:build !darwin

package workspace

func finderLabel(string) int { return 0 }

func writeFinderLabel(string, int) error {
	return errFinderColorsUnavailable
}

// ShowCharacterPalette does nothing off macOS, where there is no such palette.
func ShowCharacterPalette() {}

func writeFolderEmojiIcon(string, string) error {
	return errFolderIconsUnavailable
}

func resetFinderIcon(string) error {
	return errFinderIconsUnavailable
}
