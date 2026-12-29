//go:build !darwin && !linux && !windows

package workspace

import (
	"errors"
	"os"
)

func commitNewSave(*saveDirectory, string, string, os.FileInfo) error {
	return errors.New("atomic save is unavailable")
}

func commitExistingSave(*saveDirectory, string, string, os.FileInfo, func(string) error) error {
	return errors.New("atomic save is unavailable")
}

func nameForExchange(_ *saveDirectory, candidate, _ string) (string, error) { return candidate, nil }
