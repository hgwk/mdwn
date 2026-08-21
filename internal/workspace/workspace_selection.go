package workspace

func (s *Service) InspectWorkspace(path string) (OpenedWorkspace, error) {
	_, opened, err := inspectWorkspaceCandidate(path, s.trashRoot)
	return opened, err
}

func inspectWorkspaceCandidate(path, trashRoot string) (*Service, OpenedWorkspace, error) {
	candidate := NewService()
	candidate.trashRoot = trashRoot
	snapshot, err := candidate.Open(path)
	if err != nil {
		return nil, OpenedWorkspace{}, err
	}
	if candidate.rootIdentity == "" {
		return nil, OpenedWorkspace{}, openedWorkspaceChangedRefusal(path)
	}
	return candidate, OpenedWorkspace{
		Workspace: snapshot, WorkspaceIdentity: candidate.rootIdentity,
	}, nil
}

func (s *Service) OpenWorkspaceVerified(path, expectedIdentity string) (OpenedWorkspace, error) {
	candidate, opened, err := inspectWorkspaceCandidate(path, s.trashRoot)
	if err != nil {
		return OpenedWorkspace{}, err
	}
	if expectedIdentity == "" || opened.WorkspaceIdentity != expectedIdentity {
		return OpenedWorkspace{}, openedWorkspaceChangedRefusal(path)
	}
	*s = *candidate
	return opened, nil
}
