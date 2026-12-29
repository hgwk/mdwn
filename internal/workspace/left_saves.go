package workspace

import (
	"fmt"
	"io"
	"regexp"
	"strconv"
	"time"
)

// leftSaveAge is how old a save's own file is before it was certainly cut off,
// by a crash or a power failure. A save takes moments.
const leftSaveAge = time.Hour

// A save writes the new text beside the document, under the first of these
// names. Once whole it takes the second and the two change places, so from then
// on the file can hold the text the document had - which is another program's,
// when that wrote at the same moment. The second name says which two texts it
// may hold with nothing lost if it goes.
var (
	candidateSave = regexp.MustCompile(`^\.mdwn-save-new-([0-9a-f]{8,16})-[0-9a-f]{24}$`)
	exchangeSave  = regexp.MustCompile(`^\.mdwn-save-old-([0-9a-f]{8,16})-([0-9a-f]{32})-([0-9a-f]{32})-[0-9a-f]{24}$`)
)

func candidateSaveName(at time.Time) string {
	return fmt.Sprintf(".mdwn-save-new-%08x-%s", at.Unix(), randomSaveSuffix())
}

func exchangeSaveName(before, after string, at time.Time) string {
	return fmt.Sprintf(".mdwn-save-old-%08x-%s-%s-%s",
		at.Unix(), versionOf([]byte(before))[:32], versionOf([]byte(after))[:32], randomSaveSuffix())
}

// clearLeftSave removes what a save that was cut off left in a folder, when its
// name and its text show that it is nobody's only copy. Failing leaves it for
// the next listing.
func clearLeftSave(directory *saveDirectory, name string) {
	if match := candidateSave.FindStringSubmatch(name); match != nil {
		if longAgo(match[1]) {
			_ = directory.remove(name)
		}
		return
	}
	match := exchangeSave.FindStringSubmatch(name)
	if match == nil || !longAgo(match[1]) {
		return
	}
	file, err := directory.openFile(name, false)
	if err != nil {
		return
	}
	content, err := io.ReadAll(file)
	_ = file.Close()
	if err != nil {
		return
	}
	if text := versionOf(content)[:32]; text == match[2] || text == match[3] {
		_ = directory.remove(name)
	}
}

func longAgo(written string) bool {
	seconds, err := strconv.ParseInt(written, 16, 64)
	return err == nil && time.Since(time.Unix(seconds, 0)) > leftSaveAge
}
