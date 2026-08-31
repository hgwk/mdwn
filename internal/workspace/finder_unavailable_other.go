//go:build !darwin

package workspace

import "errors"

// Finder colours and folder icons are macOS facilities, and two files answer for
// them off macOS: the direct writers and the identity-guarded Stable variants
// beside them. Each held its own copy of these three sentences, so one could
// have been reworded without the other and the app would have given two
// different reasons for the same limitation depending on which path ran. Neither
// file compiles on macOS, so nothing here is exercised by a test run on the
// machine this is developed on - which is exactly why the wording is stated once.
var (
	errFinderColorsUnavailable = errors.New("Finder colors are available only on macOS")
	errFolderIconsUnavailable  = errors.New("folder icons are available only on macOS")
	errFinderIconsUnavailable  = errors.New("Finder icons are available only on macOS")
)
