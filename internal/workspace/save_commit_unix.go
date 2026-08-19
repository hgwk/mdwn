//go:build darwin || linux

package workspace

func commitNewSave(directory *saveDirectory, candidate, target string) error {
	return renameNoReplaceAt(directory, candidate, target)
}

func commitExistingSave(directory *saveDirectory, candidate, target string, validate func(string) error) error {
	if err := exchangeSaveFiles(directory, candidate, target); err != nil {
		return err
	}
	if err := validate(candidate); err != nil {
		if rollbackErr := exchangeSaveFiles(directory, candidate, target); rollbackErr != nil {
			return errSaveRollback
		}
		return err
	}
	return directory.remove(candidate)
}
