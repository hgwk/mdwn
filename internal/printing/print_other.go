//go:build !darwin

// Package printing opens the system's print dialog for what the window shows.
package printing

import "errors"

// Print is only written for macOS.
func Print(string) error {
	return errors.New("printing is not available on this system")
}
