//go:build !darwin

package versions

import "time"

func add(string, string, time.Time) error { return ErrUnavailable }
func list(string) ([]Version, error)      { return []Version{}, nil }
func remove(string, string) error         { return ErrUnavailable }
