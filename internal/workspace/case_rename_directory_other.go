//go:build !darwin && !windows

package workspace

func directoryContainsExactName(*saveDirectory, string) (bool, error) { return true, nil }
