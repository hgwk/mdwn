package workspace

import (
	"bytes"
	"fmt"
)

// notTextRefusal says why a document that is not UTF-8 is not opened, and what
// the reader can do about it, which depends on what the file is: text in
// another encoding can be saved again as UTF-8, and a picture named .md cannot.
func notTextRefusal(name string, data []byte) error {
	advice := "Save it as UTF-8 in another editor, then try again"
	switch {
	case bytes.HasPrefix(data, []byte("\xff\xfe")), bytes.HasPrefix(data, []byte("\xfe\xff")):
		advice = "It is UTF-16. " + advice
	case bytes.IndexByte(data[:min(len(data), 8000)], 0) >= 0:
		// The sign git reads, over as much of the file.
		advice = "It does not look like a text file. Open it in the app it was made with"
	}
	return fmt.Errorf("%q %w. %s", name, ErrNotUTF8, advice)
}
