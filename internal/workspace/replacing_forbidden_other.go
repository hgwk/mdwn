//go:build !darwin

package workspace

func replacingIsForbidden(*saveDirectory, string) bool { return false }
