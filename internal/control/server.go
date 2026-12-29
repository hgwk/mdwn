package control

import (
	"bufio"
	"context"
	"encoding/json"
	"errors"
	"net"
	"os"
	"path/filepath"
	"time"
)

// ErrAnotherAppListens is returned when a running app already holds the socket.
var ErrAnotherAppListens = errors.New("another MDWN is already listening")

// requestTime is how long a caller has to say what it wants.
const requestTime = 5 * time.Second

// Handler answers one request, calling reply once for each answer. The context
// ends when the caller hangs up.
type Handler func(ctx context.Context, request Request, reply func(Answer))

// Server listens for the mdwn command until it is closed.
type Server struct {
	listener net.Listener
	lock     *os.File
}

// Listen takes the socket at path. A lock beside it is held for as long as the
// app runs, and let go by the system however the app ends. So a socket found
// there while the lock is free was left by an app that is gone, and is removed;
// one found while it is held is never touched.
func Listen(path string, handle Handler) (*Server, error) {
	folder := filepath.Dir(path)
	if err := os.MkdirAll(folder, 0o700); err != nil {
		return nil, err
	}
	if os.Getenv(AddressVariable) == "" {
		// Its own folder, so nothing else needs to reach into it.
		if err := os.Chmod(folder, 0o700); err != nil {
			return nil, err
		}
	}
	lock, err := os.OpenFile(path+".lock", os.O_CREATE|os.O_RDWR, 0o600)
	if err != nil {
		return nil, err
	}
	// Tried again for a moment: a command looking takes the lock in passing.
	for until := time.Now().Add(100 * time.Millisecond); tryLock(lock) != nil; time.Sleep(10 * time.Millisecond) {
		if time.Now().After(until) {
			_ = lock.Close()
			return nil, ErrAnotherAppListens
		}
	}
	if err := removeLeftSocket(path); err != nil {
		_ = lock.Close()
		return nil, err
	}
	listener, err := net.Listen("unix", path)
	if err != nil {
		_ = lock.Close()
		return nil, err
	}
	if err := os.Chmod(path, 0o600); err != nil {
		_ = listener.Close()
		_ = lock.Close()
		return nil, err
	}
	server := &Server{listener: listener, lock: lock}
	go server.accept(handle)
	return server, nil
}

// appHolds says whether a running app has the lock beside the socket at path.
func appHolds(path string) bool {
	lock, err := os.OpenFile(path+".lock", os.O_RDWR, 0o600)
	if err != nil {
		return false
	}
	defer lock.Close()
	return tryLock(lock) != nil
}

// removeLeftSocket removes a socket and nothing else: a file of another kind at
// the path is somebody's.
func removeLeftSocket(path string) error {
	info, err := os.Lstat(path)
	if errors.Is(err, os.ErrNotExist) {
		return nil
	}
	if err != nil {
		return err
	}
	if info.Mode().Type() != os.ModeSocket {
		return errors.New("something other than a socket is in the way: " + path)
	}
	return os.Remove(path)
}

// Close stops listening and removes the socket. The lock's file stays: removing
// it would let two apps hold locks on two files of one name.
func (s *Server) Close() {
	_ = s.listener.Close()
	_ = s.lock.Close()
}

func (s *Server) accept(handle Handler) {
	for {
		connection, err := s.listener.Accept()
		if errors.Is(err, net.ErrClosed) {
			return
		}
		if err != nil {
			time.Sleep(100 * time.Millisecond) // out of file handles, say
			continue
		}
		go serve(connection, handle)
	}
}

func serve(connection net.Conn, handle Handler) {
	defer connection.Close()
	_ = connection.SetReadDeadline(time.Now().Add(requestTime))
	reader := bufio.NewReaderSize(connection, 64*1024)
	line, err := reader.ReadSlice('\n')
	if err != nil {
		return
	}
	encoder := json.NewEncoder(connection)
	reply := func(answer Answer) { _ = encoder.Encode(answer) }
	var request Request
	if err := json.Unmarshal(line, &request); err != nil {
		reply(Answer{Failure: "MDWN could not read the request"})
		return
	}
	if err := request.check(); err != nil {
		reply(Answer{Failure: err.Error()})
		return
	}
	_ = connection.SetReadDeadline(time.Time{})
	ctx, hungUp := context.WithCancel(context.Background())
	defer hungUp()
	go func() {
		// Nothing more is sent, so this returns when the caller is gone.
		_, _ = reader.ReadByte()
		hungUp()
	}()
	handle(ctx, request, reply)
}
