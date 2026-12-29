package cli

import (
	"os"
	"testing"
)

// A guide written over in place was left empty by a full disk, and an empty one
// is not known for ours: neither setup nor remove would touch it again.
func TestSetupThatFailsLeavesTheGuideThatWasThere(t *testing.T) {
	term := newTerminal(t)
	places := skillPlaces{home: term.Home}
	if status, _, said := term.run("skill", "setup"); status != done {
		t.Fatal(said)
	}
	earlier, err := os.Stat(places.file())
	if err != nil {
		t.Fatal(err)
	}
	if status, _, said := term.run("skill", "setup"); status != done {
		t.Fatal(said)
	}
	now, err := os.Stat(places.file())
	if err != nil {
		t.Fatal(err)
	}
	if os.SameFile(earlier, now) {
		t.Error("the guide was written over in place, not replaced whole")
	}
	if left, _ := os.ReadDir(places.home + "/.agents/skills"); len(left) != 1 {
		t.Errorf("something was left beside it: %v", left)
	}
}
