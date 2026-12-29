package workspace

import (
	"fmt"
	"testing"
	"time"
)

func sliceOf(t *testing.T, budget time.Duration) {
	t.Helper()
	previous := searchBudget
	searchBudget = budget
	t.Cleanup(func() { searchBudget = previous })
}

// Slices no longer than reading one document still get through all of them,
// and none is lost or told twice.
func TestASearchGoesOnFromWhereItsLastSliceStopped(t *testing.T) {
	files := map[string]string{}
	for index := range 100 {
		files[fmt.Sprintf("d%d/%03d.md", index%5, index)] = "nothing\nplan\n"
	}
	service := searchWorkspace(t, files)
	sliceOf(t, time.Microsecond)

	search := service.StartSearch("plan", SearchOptions{})
	slices := 0
	for done := false; !done; slices++ {
		var err error
		if done, err = service.ContinueSearch(search); err != nil {
			t.Fatal(err)
		}
		if slices > 1000 {
			t.Fatal("the search never ended")
		}
	}

	result := search.Result()
	seen := map[string]bool{}
	for _, match := range result.Matches {
		seen[match.Path] = true
	}
	if !result.Complete || len(result.Matches) != 100 || len(seen) != 100 || slices < 2 {
		t.Fatalf("complete=%v matches=%d documents=%d slices=%d", result.Complete, len(result.Matches), len(seen), slices)
	}
}

func TestASearchEndsWhenAnotherFolderIsOpened(t *testing.T) {
	service := searchWorkspace(t, map[string]string{"a.md": "plan\n"})
	search := service.StartSearch("plan", SearchOptions{})
	if _, err := service.Open(t.TempDir()); err != nil {
		t.Fatal(err)
	}

	done, err := service.ContinueSearch(search)

	if result := search.Result(); err != nil || !done || result.Complete || len(result.Matches) != 0 {
		t.Fatalf("done=%v err=%v %#v", done, err, result)
	}
}
