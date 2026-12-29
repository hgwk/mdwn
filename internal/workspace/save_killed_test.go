//go:build darwin || linux

package workspace

import (
	"bufio"
	"fmt"
	"math/rand/v2"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"strconv"
	"strings"
	"testing"
	"time"
)

const saverFolder = "MDWN_TEST_SAVER_FOLDER"

// whole is a text that can be told from a part of itself.
func whole(by string, number int) string {
	body := strings.Repeat(fmt.Sprintf("%s %d\n", by, number), 1+number%7*4000)
	return versionOf([]byte(body)) + "\n" + body
}

func isWhole(text string) bool {
	version, body, found := strings.Cut(text, "\n")
	return found && version == versionOf([]byte(body))
}

// TestSaverProcess is the other process of the test below: it saves a document
// over and over, saying first which text it read, until it is killed.
func TestSaverProcess(t *testing.T) {
	folder := os.Getenv(saverFolder)
	if folder == "" {
		t.Skip("run by TestADocumentIsWholeWheneverASaveIsKilled")
	}
	service := NewService()
	if _, err := service.Open(folder); err != nil {
		t.Fatal(err)
	}
	note := filepath.Join(folder, "note.md")
	for number := 0; ; number++ {
		read, err := service.Read(note)
		if err != nil || !isWhole(read.Content) {
			continue // being written by the other program
		}
		fmt.Println("read", read.Version)
		_, _ = service.Save(note, whole("ours", number), read.Version, read.Identity)
	}
}

// writeAs saves as other programs do.
func writeAs(way int, note, text string) error {
	switch way {
	case 0: // over the file there is
		return os.WriteFile(note, []byte(text), 0o644)
	case 1: // beside it, and then in its place
		if err := os.WriteFile(note+".tmp", []byte(text), 0o644); err != nil {
			return err
		}
		return os.Rename(note+".tmp", note)
	default: // as a new file, once the old one is deleted
		// A deletion that meets the exchange finds the file it looked up under
		// another name. The document is there all the while.
		for os.Remove(note) != nil {
			if _, err := os.Stat(note); err != nil {
				return err
			}
		}
		return os.WriteFile(note, []byte(text), 0o644)
	}
}

// MDWN_KILLS=400 kills that many saves instead of a few.
func TestADocumentIsWholeWheneverASaveIsKilled(t *testing.T) {
	kills := 12
	if set, err := strconv.Atoi(os.Getenv("MDWN_KILLS")); err == nil {
		kills = set
	}
	left := map[string]int{}
	for round := range kills {
		random := rand.New(rand.NewPCG(uint64(round), uint64(kills)))
		folder := t.TempDir()
		note := filepath.Join(folder, "note.md")
		if err := writeAs(0, note, whole("theirs", 0)); err != nil {
			t.Fatal(err)
		}
		saver := exec.Command(os.Args[0], "-test.run=^TestSaverProcess$")
		saver.Env = append(os.Environ(), saverFolder+"="+folder)
		output, err := saver.StdoutPipe()
		if err != nil {
			t.Fatal(err)
		}
		if err = saver.Start(); err != nil {
			t.Fatal(err)
		}
		lines, read := bufio.NewScanner(output), map[string]bool{}
		lines.Scan() // it has begun
		killAfter := time.Duration(random.IntN(40_000)) * time.Microsecond
		go func() {
			time.Sleep(killAfter)
			_ = saver.Process.Kill()
		}()
		read[strings.TrimPrefix(lines.Text(), "read ")] = true
		drained := make(chan struct{})
		go func() {
			for lines.Scan() {
				read[strings.TrimPrefix(lines.Text(), "read ")] = true
			}
			close(drained)
		}()
		theirs, way := "", round%4 // the fourth is no other program at all
		if way < 3 {
			time.Sleep(time.Duration(random.IntN(30_000)) * time.Microsecond)
			theirs = whole("theirs", 1+round)
			if err = writeAs(way, note, theirs); err != nil {
				t.Fatal(err)
			}
		}
		<-drained
		_ = saver.Wait()

		text, err := os.ReadFile(note)
		if err != nil || !isWhole(string(text)) {
			t.Fatalf("round %d: the document is not whole: %d bytes, %v", round, len(text), err)
		}
		kept := string(text) == theirs || theirs == "" || read[versionOf([]byte(theirs))]
		for _, name := range hiddenIn(t, folder) {
			hidden, err := os.ReadFile(filepath.Join(folder, name))
			if err != nil {
				t.Fatal(err)
			}
			kept = kept || string(hidden) == theirs
			left[name[:14]]++
			// As the next day finds it.
			old := regexp.MustCompile(`-[0-9a-f]{8}-`).ReplaceAllString(name, fmt.Sprintf("-%08x-", time.Now().Add(-2*leftSaveAge).Unix()))
			if err = os.Rename(filepath.Join(folder, name), filepath.Join(folder, old)); err != nil {
				t.Fatal(err)
			}
		}
		if !kept {
			t.Fatalf("round %d: what the other program wrote (way %d) is nowhere, and was never read", round, way)
		}
		if _, err = NewService().Open(folder); err != nil {
			t.Fatal(err)
		}
		for _, name := range hiddenIn(t, folder) {
			if hidden, _ := os.ReadFile(filepath.Join(folder, name)); string(hidden) != theirs {
				t.Fatalf("round %d: %s was left for good", round, name)
			}
		}
	}
	t.Logf("left behind by %d kills: %v", kills, left)
}
