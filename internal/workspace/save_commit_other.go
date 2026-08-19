//go:build !darwin && !linux && !windows

package workspace

import "errors"

func commitNewSave(*saveDirectory, string, string) error {
	return errors.New("atomic save is unavailable")
}

func commitExistingSave(*saveDirectory, string, string, func(string) error) error {
	return errors.New("atomic save is unavailable")
}
