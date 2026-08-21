//go:build darwin || windows

package workspace

import "strings"

func caseOnlyNames(source, target string) bool {
	return source != target && strings.EqualFold(source, target)
}
