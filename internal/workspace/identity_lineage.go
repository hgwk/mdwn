package workspace

type entryIdentityLineage struct {
	current  string
	accepted map[string]struct{}
}

func (s *Service) expectedIdentityMatches(path, expected, current string) bool {
	if expected == "" || current == "" {
		return false
	}
	if expected == current {
		return true
	}
	lineage, ok := s.identityLineage[path]
	if !ok || lineage.current != current {
		return false
	}
	_, ok = lineage.accepted[expected]
	return ok
}

func (s *Service) recordIdentityChange(path, previous, current string) {
	if current == "" {
		return
	}
	if s.identityLineage == nil {
		s.identityLineage = make(map[string]entryIdentityLineage)
	}
	accepted := map[string]struct{}{current: {}}
	if previous != "" {
		accepted[previous] = struct{}{}
	}
	if existing, ok := s.identityLineage[path]; ok && existing.current == previous {
		for identity := range existing.accepted {
			accepted[identity] = struct{}{}
		}
	}
	s.identityLineage[path] = entryIdentityLineage{current: current, accepted: accepted}
	patchEntryIdentity(s.lastSnapshot.Tree, path, current)
}

func (s *Service) rememberSnapshotIdentities(snapshot Snapshot) {
	next := make(map[string]entryIdentityLineage)
	var visit func([]Entry)
	visit = func(entries []Entry) {
		for _, entry := range entries {
			if entry.Identity != "" {
				lineage := entryIdentityLineage{
					current: entry.Identity, accepted: map[string]struct{}{entry.Identity: {}},
				}
				if existing, ok := s.identityLineage[entry.Path]; ok && existing.current == entry.Identity {
					lineage = existing
				}
				next[entry.Path] = lineage
			}
			visit(entry.Children)
		}
	}
	visit(snapshot.Tree)
	s.identityLineage = next
}

func patchEntryIdentity(entries []Entry, path, identity string) bool {
	for index := range entries {
		if entries[index].Path == path {
			entries[index].Identity = identity
			return true
		}
		if patchEntryIdentity(entries[index].Children, path, identity) {
			return true
		}
	}
	return false
}
