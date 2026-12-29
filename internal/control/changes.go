package control

import "strings"

// LineChange is one place where a document differs from what it was. Line is
// where it starts now, counted from 1, Lines how many lines stand there now, and
// Removed how many of the earlier ones are gone from there.
type LineChange struct {
	Line    int `json:"line"`
	Lines   int `json:"lines"`
	Removed int `json:"removed"`
}

// Changes are the places where two versions of a text differ, never nil. Lines
// standing once in each are matched first, as Git's patience diff does it, and
// a stretch between them with none is one change.
func Changes(before, after string) []LineChange {
	found := []LineChange{}
	a, b := splitLines(before), splitLines(after)
	var compare func(fromA, toA, fromB, toB int)
	compare = func(fromA, toA, fromB, toB int) {
		for fromA < toA && fromB < toB && a[fromA] == b[fromB] {
			fromA, fromB = fromA+1, fromB+1
		}
		for fromA < toA && fromB < toB && a[toA-1] == b[toB-1] {
			toA, toB = toA-1, toB-1
		}
		if fromA == toA && fromB == toB {
			return
		}
		shared := sharedOnce(a[fromA:toA], b[fromB:toB])
		if len(shared) == 0 {
			found = append(found, LineChange{Line: fromB + 1, Lines: toB - fromB, Removed: toA - fromA})
			return
		}
		atA, atB := fromA, fromB
		for _, pair := range shared {
			compare(atA, fromA+pair[0], atB, fromB+pair[1])
			atA, atB = fromA+pair[0]+1, fromB+pair[1]+1
		}
		compare(atA, toA, atB, toB)
	}
	compare(0, len(a), 0, len(b))
	return found
}

func splitLines(text string) []string {
	lines := strings.SplitAfter(text, "\n")
	if lines[len(lines)-1] == "" {
		lines = lines[:len(lines)-1]
	}
	return lines
}

// sharedOnce pairs the lines standing once in each: the longest run of them
// that comes in the same order in both.
func sharedOnce(a, b []string) [][2]int {
	countA, inB := map[string]int{}, map[string]int{}
	for _, line := range a {
		countA[line]++
	}
	for at, line := range b {
		if _, again := inB[line]; again {
			at = -1
		}
		inB[line] = at
	}
	var pairs [][2]int
	for at, line := range a {
		if other, there := inB[line]; there && other >= 0 && countA[line] == 1 {
			pairs = append(pairs, [2]int{at, other})
		}
	}
	// The longest increasing run of b's, by patience sorting.
	var piles []int
	before := make([]int, len(pairs))
	for index, pair := range pairs {
		low, high := 0, len(piles)
		for low < high {
			if middle := (low + high) / 2; pairs[piles[middle]][1] < pair[1] {
				low = middle + 1
			} else {
				high = middle
			}
		}
		before[index] = -1
		if low > 0 {
			before[index] = piles[low-1]
		}
		piles = append(piles[:low], append([]int{index}, piles[min(low+1, len(piles)):]...)...)
	}
	if len(piles) == 0 {
		return nil
	}
	run := make([][2]int, len(piles))
	for at, index := len(piles)-1, piles[len(piles)-1]; at >= 0; at, index = at-1, before[index] {
		run[at] = pairs[index]
	}
	return run
}
