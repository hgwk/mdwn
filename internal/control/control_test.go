package control

import (
	"context"
	"errors"
	"net"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

// socketPath is short: a test's own folder is past what a socket path can be.
func socketPath(t *testing.T) string {
	t.Helper()
	folder, err := os.MkdirTemp("/tmp", "mdwn")
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = os.RemoveAll(folder) })
	return filepath.Join(folder, "cli", "s.sock")
}

// window answers every request the desk is given, as the frontend does.
func window(answer func(*Desk, Asked)) *Desk {
	var desk *Desk
	desk = NewDesk(func() {
		for _, asked := range desk.Take() {
			go answer(desk, asked)
		}
	})
	return desk
}

func listen(t *testing.T, path string, desk *Desk) *Server {
	t.Helper()
	server, err := Listen(path, desk.Serve)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(server.Close)
	return server
}

func TestARequestIsAnsweredOverASocketOnlyTheUserCanReach(t *testing.T) {
	path := socketPath(t)
	listen(t, path, window(func(desk *Desk, asked Asked) {
		desk.Reply(asked.ID, Answer{Path: asked.Path})
	}))
	call, err := Dial(path, Request{Command: Open, Path: "/w/회의.md", Line: 3})
	if err != nil {
		t.Fatal(err)
	}
	defer call.Close()
	if answer, err := call.Next(); err != nil || answer.Path != "/w/회의.md" {
		t.Fatalf("%+v %v", answer, err)
	}
	for name, want := range map[string]os.FileMode{path: 0o600, filepath.Dir(path): 0o700} {
		info, err := os.Stat(name)
		if err != nil || info.Mode().Perm() != want {
			t.Errorf("%s has mode %v, want %v (%v)", name, info.Mode().Perm(), want, err)
		}
	}
}

func TestWaitEndsWhenTheDocumentIsClosed(t *testing.T) {
	path := socketPath(t)
	opened := make(chan int, 1)
	desk := window(func(desk *Desk, asked Asked) {
		desk.Reply(asked.ID, Answer{Path: asked.Path})
		opened <- asked.ID
	})
	listen(t, path, desk)
	call, err := Dial(path, Request{Command: Open, Path: "/w/a.md", Wait: true})
	if err != nil {
		t.Fatal(err)
	}
	defer call.Close()
	if answer, err := call.Next(); err != nil || answer.Closed {
		t.Fatalf("%+v %v", answer, err)
	}
	if !desk.DocumentClosed(<-opened, "/w/renamed.md") {
		t.Error("nobody was said to wait")
	}
	if answer, err := call.Next(); err != nil || !answer.Closed || answer.Path != "/w/renamed.md" {
		t.Fatalf("%+v %v", answer, err)
	}
}

func TestNobodyWaitsOnceTheCommandIsEnded(t *testing.T) {
	path := socketPath(t)
	opened := make(chan int, 1)
	desk := window(func(desk *Desk, asked Asked) {
		desk.Reply(asked.ID, Answer{Path: asked.Path})
		opened <- asked.ID
	})
	listen(t, path, desk)
	call, err := Dial(path, Request{Command: Open, Path: "/w/a.md", Wait: true})
	if err != nil {
		t.Fatal(err)
	}
	if _, err := call.Next(); err != nil {
		t.Fatal(err)
	}
	id := <-opened
	call.Close()
	for until := time.Now().Add(2 * time.Second); desk.find(id) != nil && time.Now().Before(until); {
		time.Sleep(5 * time.Millisecond)
	}
	if desk.DocumentClosed(id, "/w/a.md") {
		t.Error("a command that was ended was said to wait")
	}
}

func TestARequestTheCallerGaveUpOnIsNotHandedToTheWindow(t *testing.T) {
	desk := NewDesk(func() {})
	ctx, cancel := context.WithCancel(context.Background())
	cancel()
	desk.Serve(ctx, Request{Command: Open, Path: "/w/a.md", Wait: true}, func(Answer) {})
	if taken := desk.Take(); len(taken) != 0 {
		t.Fatalf("still asked: %+v", taken)
	}
}

func TestAnOpenThatIsLateStillStands(t *testing.T) {
	before := openTime
	openTime = 10 * time.Millisecond
	defer func() { openTime = before }()
	desk := NewDesk(func() {})
	var said Answer
	desk.Serve(context.Background(), Request{Command: Open, Path: "/w/a.md"}, func(answer Answer) { said = answer })
	if !strings.Contains(said.Failure, "not opened it yet") {
		t.Fatalf("%+v", said)
	}
	if taken := desk.Take(); len(taken) != 1 {
		t.Fatalf("a window that is ready now is asked %+v", taken)
	}
}

func TestNobodyListening(t *testing.T) {
	path := socketPath(t)
	if _, err := Dial(path, Request{Command: Current}); !errors.Is(err, ErrNotRunning) {
		t.Fatalf("no socket: %v", err)
	}
	// A socket whose app was killed: the file is there and nobody answers.
	if err := os.MkdirAll(filepath.Dir(path), 0o700); err != nil {
		t.Fatal(err)
	}
	left, err := net.ListenUnix("unix", &net.UnixAddr{Name: path, Net: "unix"})
	if err != nil {
		t.Fatal(err)
	}
	left.SetUnlinkOnClose(false)
	_ = left.Close()
	if _, err := Dial(path, Request{Command: Current}); !errors.Is(err, ErrNotRunning) {
		t.Fatalf("a left socket: %v", err)
	}
	listen(t, path, window(func(desk *Desk, asked Asked) { desk.Reply(asked.ID, Answer{State: &State{}}) }))
	call, err := Dial(path, Request{Command: Current})
	if err != nil {
		t.Fatalf("the left socket was not replaced: %v", err)
	}
	call.Close()
}

func TestASecondAppLeavesTheFirstOnesSocketAlone(t *testing.T) {
	path := socketPath(t)
	desk := window(func(desk *Desk, asked Asked) { desk.Reply(asked.ID, Answer{Path: "first"}) })
	listen(t, path, desk)
	if _, err := Listen(path, desk.Serve); !errors.Is(err, ErrAnotherAppListens) {
		t.Fatalf("%v", err)
	}
	call, err := Dial(path, Request{Command: Current})
	if err != nil {
		t.Fatal(err)
	}
	defer call.Close()
	if answer, err := call.Next(); err != nil || answer.Path != "first" {
		t.Fatalf("%+v %v", answer, err)
	}
}

func TestAFileInTheSocketsPlaceIsKept(t *testing.T) {
	path := socketPath(t)
	if err := os.MkdirAll(filepath.Dir(path), 0o700); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(path, []byte("mine"), 0o600); err != nil {
		t.Fatal(err)
	}
	if _, err := Listen(path, NewDesk(func() {}).Serve); err == nil {
		t.Fatal("listened over somebody's file")
	}
	if kept, _ := os.ReadFile(path); string(kept) != "mine" {
		t.Fatalf("the file holds %q", kept)
	}
}

func TestTheAppEndingEndsTheWait(t *testing.T) {
	path := socketPath(t)
	if err := os.MkdirAll(filepath.Dir(path), 0o700); err != nil {
		t.Fatal(err)
	}
	listener, err := net.Listen("unix", path)
	if err != nil {
		t.Fatal(err)
	}
	defer listener.Close()
	go func() {
		connection, _ := listener.Accept()
		_, _ = connection.Read(make([]byte, 1024))
		_ = connection.Close()
	}()
	call, err := Dial(path, Request{Command: Open, Wait: true})
	if err != nil {
		t.Fatal(err)
	}
	defer call.Close()
	if _, err := call.Next(); !errors.Is(err, ErrHungUp) {
		t.Fatalf("%v", err)
	}
}

func TestAnUnknownCommandAndAPathTooLongAreExplained(t *testing.T) {
	var said Answer
	NewDesk(func() {}).Serve(context.Background(), Request{Command: "later"}, func(answer Answer) { said = answer })
	if said.Failure == "" {
		t.Fatal("nothing said")
	}
	t.Setenv(AddressVariable, "/"+strings.Repeat("a", 200))
	if _, err := Address(); err == nil || !strings.Contains(err.Error(), AddressVariable) {
		t.Fatalf("%v", err)
	}
}
