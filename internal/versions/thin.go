package versions

import (
	"slices"
	"time"
)

const (
	// newest is how many are kept however close together they are.
	newest = 5
	oldest = 30 * 24 * time.Hour
)

// stale are the versions that can go: past the newest few, one stays for each
// hour of the last day and for each day of the last thirty. Only MDWN's own are
// counted or removed; the others belong to the app that kept them.
func stale(all []Version, now time.Time) []Version {
	var own, gone []Version
	for _, version := range all {
		if !version.kept.IsZero() {
			own = append(own, version)
		}
	}
	slices.SortStableFunc(own, func(a, b Version) int { return b.kept.Compare(a.kept) })
	taken := map[string]bool{}
	for index, version := range own {
		age := now.Sub(version.kept)
		span := version.kept.Local().Format("2006-01-02 15")
		if age > 24*time.Hour {
			span = version.kept.Local().Format("2006-01-02")
		}
		if index >= newest && (age > oldest || taken[span]) {
			gone = append(gone, version)
			continue
		}
		taken[span] = true
	}
	return gone
}
