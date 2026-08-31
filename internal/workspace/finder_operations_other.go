//go:build !darwin

package workspace

func setFinderLabelStable(*Service, string, inspectedEntry, int) error {
	return errFinderColorsUnavailable
}

func setFolderEmojiIconStable(*Service, string, inspectedEntry, string) error {
	return errFolderIconsUnavailable
}

func resetFinderIconStable(*Service, string, inspectedEntry) error {
	return errFinderIconsUnavailable
}
