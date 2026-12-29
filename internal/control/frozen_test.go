package control

import (
	"errors"
	"net"
	"os"
	"path/filepath"
	"testing"
	"time"
)

// The system takes a call for an app that is stopped or stuck, so connecting
// says nothing. An agent that asked what is in front waited on it for ever.
func TestAnAppThatNeverAnswersIsGivenUpOn(t *testing.T) {
	path := socketPath(t)
	if err := os.MkdirAll(filepath.Dir(path), 0o700); err != nil {
		t.Fatal(err)
	}
	listener, err := net.Listen("unix", path)
	if err != nil {
		t.Fatal(err)
	}
	defer listener.Close()
	defer func(state, open, spare time.Duration) { stateTime, openTime, spareTime = state, open, spare }(stateTime, openTime, spareTime)
	stateTime, openTime, spareTime = 20*time.Millisecond, 20*time.Millisecond, 20*time.Millisecond

	for _, request := range []Request{{Command: Current}, {Command: Open, Path: "/w/a.md"}} {
		call, err := Dial(path, request)
		if err != nil {
			t.Fatal(err)
		}
		told := make(chan error, 1)
		go func() { _, err := call.Next(); told <- err }()
		select {
		case err := <-told:
			if !errors.Is(err, ErrNoAnswer) {
				t.Errorf("%s: %v", request.Command, err)
			}
		case <-time.After(2 * time.Second):
			t.Errorf("%s is still waiting", request.Command)
		}
		call.Close()
	}
	// Waiting for a tab to close has no end of its own.
	call, err := Dial(path, Request{Command: Open, Path: "/w/a.md", Wait: true})
	if err != nil {
		t.Fatal(err)
	}
	told := make(chan error, 1)
	go func() { _, err := call.Next(); told <- err }()
	select {
	case err := <-told:
		t.Errorf("--wait gave up: %v", err)
	case <-time.After(300 * time.Millisecond):
	}
	call.Close()
}
