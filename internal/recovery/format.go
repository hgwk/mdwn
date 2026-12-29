package recovery

import (
	"bytes"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"time"
)

var errDamaged = errors.New("the recovery copy is damaged")

// header is the first line of a copy. The text follows it exactly as it was, so
// a copy this program can no longer read is still readable by a person.
type header struct {
	Path      string `json:"path"`
	Workspace string `json:"workspace"`
	Version   string `json:"version"`
	Identity  string `json:"identity"`
	SavedAt   int64  `json:"savedAt"`
	Checksum  string `json:"checksum"`
}

func encode(edit Edit, now time.Time) ([]byte, error) {
	line, err := json.Marshal(header{
		Path: edit.Path, Workspace: edit.Workspace, Version: edit.Version, Identity: edit.Identity,
		SavedAt: now.UnixMilli(), Checksum: checksum([]byte(edit.Content)),
	})
	if err != nil {
		return nil, err
	}
	return append(append(line, '\n'), edit.Content...), nil
}

func decode(data []byte) (Copy, error) {
	line, content, found := bytes.Cut(data, []byte{'\n'})
	var head header
	if !found || json.Unmarshal(line, &head) != nil || head.Path == "" || head.Checksum != checksum(content) {
		return Copy{}, errDamaged
	}
	return Copy{SavedAt: head.SavedAt, Edit: Edit{
		Path: head.Path, Workspace: head.Workspace, Content: string(content),
		Version: head.Version, Identity: head.Identity,
	}}, nil
}

func checksum(content []byte) string {
	sum := sha256.Sum256(content)
	return hex.EncodeToString(sum[:])
}
