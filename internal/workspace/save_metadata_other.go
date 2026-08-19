//go:build !darwin

package workspace

func copySaveMetadata(_, _ string) error { return nil }
