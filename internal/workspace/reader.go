package workspace

// Reader is the folder open now, to be read from without holding up whoever
// changes the service: a read can take as long as a drive likes. It goes on
// reading that folder when another is opened, and is for nothing but reading.
func (s *Service) Reader() *Service {
	return &Service{root: s.root, rootReal: s.rootReal, rootInfo: s.rootInfo, rootIdentity: s.rootIdentity}
}
