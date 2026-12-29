//go:build darwin || linux

package recovery

import (
	"bufio"
	"fmt"
	"math/rand/v2"
	"os"
	"os/exec"
	"path/filepath"
	"strconv"
	"strings"
	"testing"
	"time"

	"MDWN/internal/workspace"
)

const keeperFolder = "MDWN_TEST_KEEPER_FOLDER"

// whole is a text that can be told from a part of itself.
func whole(number int) string {
	body := strings.Repeat(fmt.Sprintf("edit %d\n", number), 1+number%7*4000)
	return checksum([]byte(body)) + "\n" + body
}

func numberOf(text string) (int, bool) {
	sum, body, found := strings.Cut(text, "\n")
	if !found || sum != checksum([]byte(body)) {
		return 0, false
	}
	first, _, _ := strings.Cut(strings.TrimPrefix(body, "edit "), "\n")
	number, err := strconv.Atoi(first)
	return number, err == nil
}

// TestKeeperProcess is the other process of the test below: it keeps an edit,
// saves it in the document, and removes the copy, over and over until it is
// killed. It says which edit it has kept once it has.
func TestKeeperProcess(t *testing.T) {
	folder := os.Getenv(keeperFolder)
	if folder == "" {
		t.Skip("run by TestAnEditIsInACopyOrTheDocumentWheneverMDWNIsKilled")
	}
	documents, store := workspace.NewService(), NewStore(filepath.Join(folder, "copies"))
	if _, err := documents.Open(filepath.Join(folder, "notes")); err != nil {
		t.Fatal(err)
	}
	note := filepath.Join(folder, "notes", "note.md")
	for number := 1; ; {
		read, err := documents.Read(note)
		if err != nil {
			t.Fatal(err)
		}
		id := ""
		for range 3 { // the edit goes on, in the same copy
			edit := Edit{Path: note, Content: whole(number), Version: read.Version, Base: &read.Content}
			if id, err = store.Keep(id, edit); err != nil {
				t.Fatal(err)
			}
			fmt.Println(number)
			number++
		}
		if _, err = documents.Save(note, whole(number-1), read.Version, read.Identity); err != nil {
			t.Fatal(err)
		}
		if err = store.Remove(id); err != nil {
			t.Fatal(err)
		}
	}
}

// MDWN_KILLS=400 kills that many times instead of a few.
func TestAnEditIsInACopyOrTheDocumentWheneverMDWNIsKilled(t *testing.T) {
	kills := 12
	if set, err := strconv.Atoi(os.Getenv("MDWN_KILLS")); err == nil {
		kills = set
	}
	left, based := 0, 0
	for round := range kills {
		random := rand.New(rand.NewPCG(uint64(round), uint64(kills)))
		folder := t.TempDir()
		notes, copies := filepath.Join(folder, "notes"), filepath.Join(folder, "copies")
		note := filepath.Join(notes, "note.md")
		// Beside a copy that is damaged and one from an earlier run.
		earlier, err := NewStore(copies).Keep("", Edit{Path: "/elsewhere.md", Content: "earlier"})
		if err == nil {
			err = os.WriteFile(filepath.Join(copies, strings.Repeat("0", 32)+extension), []byte("cut off"), 0o600)
		}
		if err == nil {
			err = os.Mkdir(notes, 0o755)
		}
		if err == nil {
			err = os.WriteFile(note, []byte(whole(0)), 0o644)
		}
		if err != nil {
			t.Fatal(err)
		}
		keeper := exec.Command(os.Args[0], "-test.run=^TestKeeperProcess$")
		keeper.Env = append(os.Environ(), keeperFolder+"="+folder)
		output, err := keeper.StdoutPipe()
		if err == nil {
			err = keeper.Start()
		}
		if err != nil {
			t.Fatal(err)
		}
		said := bufio.NewScanner(output)
		said.Scan()
		last := said.Text()
		killAfter := time.Duration(random.IntN(60_000)) * time.Microsecond
		go func() {
			time.Sleep(killAfter)
			_ = keeper.Process.Kill()
		}()
		for said.Scan() {
			last = said.Text()
		}
		_ = keeper.Wait()
		kept, err := strconv.Atoi(last)
		if err != nil {
			t.Fatalf("round %d: the other process said %q", round, last)
		}

		text, err := os.ReadFile(note)
		newest, isWhole := numberOf(string(text))
		if err != nil || !isWhole {
			t.Fatalf("round %d: the document is not whole: %v", round, err)
		}
		// As the next day finds what was being written.
		unfinished, _ := filepath.Glob(filepath.Join(copies, temporaryName))
		left += len(unfinished)
		for _, path := range unfinished {
			old := time.Now().Add(-2 * abandonedAfter)
			if err = os.Chtimes(path, old, old); err != nil {
				t.Fatal(err)
			}
		}
		listing, err := NewStore(copies).List()
		if err != nil || listing.Damaged != 1 || listing.Unreadable != 0 {
			t.Fatalf("round %d: %d damaged, %d unreadable, %v", round, listing.Damaged, listing.Unreadable, err)
		}
		foundEarlier := false
		for _, copy := range listing.Copies {
			if copy.ID == earlier {
				foundEarlier = copy.Content == "earlier"
				continue
			}
			number, isWhole := numberOf(copy.Content)
			if !isWhole {
				t.Fatalf("round %d: a copy is not whole", round)
			}
			newest = max(newest, number)
			if copy.Base != nil {
				based++
				if _, isWhole := numberOf(*copy.Base); !isWhole {
					t.Fatalf("round %d: the text a copy began from is not whole", round)
				}
			}
		}
		if !foundEarlier {
			t.Fatalf("round %d: the copy from an earlier run is not offered", round)
		}
		if newest < kept {
			t.Fatalf("round %d: edit %d was kept, and the newest there is %d", round, kept, newest)
		}
		if unfinished, _ = filepath.Glob(filepath.Join(copies, temporaryName)); len(unfinished) > 0 {
			t.Fatalf("round %d: left for good: %v", round, unfinished)
		}
	}
	t.Logf("%d kills: %d writes cut off, %d copies with the text they began from", kills, left, based)
}
