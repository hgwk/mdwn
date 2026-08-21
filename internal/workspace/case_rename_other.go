//go:build !darwin && !windows

package workspace

func caseOnlyNames(string, string) bool { return false }
