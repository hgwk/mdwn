package workspace

func (s *Service) finishCreatedFolder(
	before Snapshot, parent, path, name string, refresh func() (Snapshot, error),
	identities ...string,
) CreateFolderResult {
	result := finishCreatedFolder(before, parent, path, name, refresh, identities...)
	s.rememberSnapshot(result.Workspace)
	return result
}

func (s *Service) finishCreatedDocument(
	before Snapshot, document Document, refresh func() (Snapshot, error),
	identities ...string,
) DocumentMutationResult {
	result := finishCreatedDocument(before, document, refresh, identities...)
	s.rememberSnapshot(result.Workspace)
	return result
}

func (s *Service) finishRenamedEntry(
	before Snapshot, oldPath, newPath string, isDir bool, refresh func() (Snapshot, error),
) RenameResult {
	result := finishRenamedEntry(before, oldPath, newPath, isDir, refresh)
	s.rememberSnapshot(result.Workspace)
	return result
}

func (s *Service) finishTrashedEntry(
	before Snapshot, path string, isDir bool, refresh func() (Snapshot, error),
) TrashResult {
	result := finishTrashedEntry(before, path, isDir, refresh)
	s.rememberSnapshot(result.Workspace)
	return result
}

func (s *Service) finishFinderMutation(
	before Snapshot, path string, label *int, refresh func() (Snapshot, error),
) EntryMutationResult {
	result := finishFinderMutation(before, path, label, refresh)
	s.rememberSnapshot(result.Workspace)
	return result
}
