package versions

import (
	"errors"
	"os"
	"slices"
	"unicode/utf8"
)

var (
	errGone    = errors.New("that version is no longer kept")
	errNotText = errors.New("that version is not text MDWN can show")
)

// List is every version kept of a document, by any app, the latest first.
func List(path string) ([]Version, error) {
	all, err := list(path)
	if err != nil {
		return nil, err
	}
	slices.SortStableFunc(all, func(a, b Version) int { return int(b.ModifiedAt - a.ModifiedAt) })
	return all, nil
}

// Read is the text of one, unless it is larger than limit.
func Read(path, id string, limit int64) (string, error) {
	all, err := list(path)
	if err != nil {
		return "", err
	}
	at := slices.IndexFunc(all, func(version Version) bool { return version.ID == id })
	if at < 0 {
		return "", errGone
	}
	info, err := os.Stat(all[at].file)
	if err != nil {
		return "", errGone
	}
	if info.Size() > limit {
		return "", errNotText
	}
	content, err := os.ReadFile(all[at].file)
	if err != nil {
		return "", errGone
	}
	if !utf8.Valid(content) {
		return "", errNotText
	}
	return string(content), nil
}
