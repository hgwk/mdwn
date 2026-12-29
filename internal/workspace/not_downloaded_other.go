//go:build !darwin

package workspace

func onlyInTheCloud(*saveDirectory, string) bool { return false }
