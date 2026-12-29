package control

import (
	"encoding/json"
	"errors"
	"io"
	"net"
	"os"
	"time"
)

// ErrNotRunning is returned when no app answers at the address.
var ErrNotRunning = errors.New("MDWN is not running")

// ErrBusy is returned when an app is running and does not take the call.
var ErrBusy = errors.New("MDWN is running but did not take the command; try again in a moment")

// busyTime is how long an app that is running is given to take a call.
var busyTime = requestTime + time.Second

// ErrHungUp is returned when the app ends before it has answered.
var ErrHungUp = errors.New("MDWN quit before it answered")

// ErrNoAnswer is returned when an app took the call and said nothing in time.
var ErrNoAnswer = errors.New("MDWN is running but has not answered; it may be stuck or asking something in its window")

// spareTime is how much longer than the app gives its window a caller waits.
var spareTime = 3 * time.Second

// ErrNotAllowed is returned when the system will not let this process connect:
// the socket is the user's own, so something is confining the process.
var ErrNotAllowed = errors.New("this process is not allowed to reach MDWN (operation not permitted); a sandbox may be blocking its socket")

// Call is a request made of the running app.
type Call struct {
	connection net.Conn
	answers    *json.Decoder
}

// Dial asks the app at path. Close ends the call, and with it the wait for any
// answer still to come.
func Dial(path string, request Request) (*Call, error) {
	connection, err := net.DialTimeout("unix", path, time.Second)
	// An app with a crowd waiting refuses the next caller just as a socket left
	// behind does, and only the lock tells them apart.
	for until := time.Now().Add(busyTime); err != nil && saysNobodyListens(err) && appHolds(path); {
		if time.Now().After(until) {
			return nil, ErrBusy
		}
		time.Sleep(50 * time.Millisecond)
		connection, err = net.DialTimeout("unix", path, time.Second)
	}
	if err != nil {
		if saysNobodyListens(err) {
			return nil, ErrNotRunning
		}
		if errors.Is(err, os.ErrPermission) {
			return nil, ErrNotAllowed
		}
		return nil, err
	}
	if !request.Wait {
		limit := openTime
		if request.Command == Current || request.Command == Selection {
			limit = stateTime
		}
		_ = connection.SetDeadline(time.Now().Add(limit + spareTime))
	}
	if err := json.NewEncoder(connection).Encode(request); err != nil {
		_ = connection.Close()
		return nil, ErrHungUp
	}
	return &Call{connection: connection, answers: json.NewDecoder(connection)}, nil
}

// Next waits for the app's next answer.
func (c *Call) Next() (Answer, error) {
	var answer Answer
	if err := c.answers.Decode(&answer); err != nil {
		if errors.Is(err, os.ErrDeadlineExceeded) {
			return Answer{}, ErrNoAnswer
		}
		var network net.Error
		if errors.Is(err, io.EOF) || errors.Is(err, io.ErrUnexpectedEOF) || errors.As(err, &network) {
			return Answer{}, ErrHungUp
		}
		return Answer{}, err
	}
	return answer, nil
}

func (c *Call) Close() { _ = c.connection.Close() }
