package versions

import (
	"fmt"
	"reflect"
	"testing"
	"time"
)

func TestKeepsWhatIsWorthGoingBackTo(t *testing.T) {
	now := time.Unix(1_800_000_000, 0)
	var kept []string
	keeper := NewKeeper()
	keeper.now = func() time.Time { return now }
	keeper.store = func(_ string, content []byte, _, _ time.Time) error {
		kept = append(kept, string(content))
		return nil
	}
	save := func(before, after string) {
		keeper.Replaced("/w/a.md", []byte(before), now, []byte(after))
		keeper.Finish(time.Second)
	}
	save("as it was", "one")
	save("one", "two") // the reader's own, moments later
	now = now.Add(between)
	save("two", "three")
	save("three", "four")
	save("an agent's", "five") // written by another program
	save("five", "five")
	if want := []string{"as it was", "two", "an agent's"}; !reflect.DeepEqual(kept, want) {
		t.Fatalf("kept %q, want %q", kept, want)
	}
}

func TestADocumentJustBegunKeepsNothingYet(t *testing.T) {
	keeper := NewKeeper()
	keeper.store = func(_ string, content []byte, _, _ time.Time) error {
		t.Errorf("kept %q", content)
		return nil
	}
	keeper.Replaced("/w/a.md", nil, time.Now(), []byte("H"))
	keeper.Replaced("/w/a.md", []byte("H"), time.Now(), []byte("Hello"))
	keeper.Finish(time.Second)
}

func TestFinishDoesNotWaitForAStoreThatNeverAnswers(t *testing.T) {
	keeper := NewKeeper()
	answer := make(chan struct{})
	defer close(answer)
	keeper.store = func(string, []byte, time.Time, time.Time) error { <-answer; return nil }
	keeper.Replaced("/w/a.md", []byte("before"), time.Now(), []byte("after"))
	begun := time.Now()
	keeper.Finish(20 * time.Millisecond)
	if took := time.Since(begun); took > time.Second {
		t.Fatalf("waited %v", took)
	}
}

// Kept every ten minutes for forty days, thinned each time as it is in use.
func TestThinningLeavesHoursOfADayAndDaysOfAMonth(t *testing.T) {
	now := time.Date(2026, 6, 1, 0, 5, 0, 0, time.Local)
	other := Version{ID: "another app's", ModifiedAt: 1}
	all := []Version{other}
	for index := range 40 * 24 * 6 {
		now = now.Add(between)
		all = append(all, Version{ID: fmt.Sprint(index), kept: now})
		gone := map[string]bool{}
		for _, version := range stale(all, now) {
			gone[version.ID] = true
		}
		var left []Version
		for _, version := range all {
			if !gone[version.ID] {
				left = append(left, version)
			}
		}
		all = left
	}
	if all[0] != other {
		t.Fatal("a version another app kept was removed")
	}
	var hours, days int
	for _, version := range all[1:] {
		if now.Sub(version.kept) <= 24*time.Hour {
			hours++
		} else {
			days++
		}
	}
	if hours < 24 || hours > 30 || days < 29 || days > 31 {
		t.Fatalf("%d of the last day and %d older", hours, days)
	}
}
