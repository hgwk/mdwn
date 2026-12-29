package control

import (
	"context"
	"sync"
)

// Desk holds requests until the window has answered them. The window is told
// there is something to take and comes for it, so a request made while the app
// is still starting waits for a window that can answer.
type Desk struct {
	tell func()

	mu      sync.Mutex
	last    int
	waiting []Asked
	open    map[int]*asking
}

type asking struct {
	answer chan Answer
	closed chan string
}

// NewDesk calls tell, from any goroutine, when there is a request to take.
func NewDesk(tell func()) *Desk {
	return &Desk{tell: tell, open: map[int]*asking{}}
}

// Pending is a request the window has been asked.
type Pending struct {
	desk *Desk
	id   int
	*asking
}

// Ask puts a request before the window.
func (d *Desk) Ask(request Request) *Pending {
	d.mu.Lock()
	d.last++
	pending := &Pending{desk: d, id: d.last, asking: &asking{answer: make(chan Answer, 1), closed: make(chan string, 1)}}
	d.open[pending.id] = pending.asking
	d.waiting = append(d.waiting, Asked{ID: pending.id, Request: request})
	d.mu.Unlock()
	d.tell()
	return pending
}

// Answer waits for the window's answer.
func (p *Pending) Answer(ctx context.Context) (Answer, error) {
	select {
	case answer := <-p.answer:
		return answer, nil
	case <-ctx.Done():
		return Answer{}, ctx.Err()
	}
}

// Closed waits for the document it opened to be closed, and gives the path it
// had by then.
func (p *Pending) Closed(ctx context.Context) (string, error) {
	select {
	case path := <-p.closed:
		return path, nil
	case <-ctx.Done():
		return "", ctx.Err()
	}
}

// StopListening is called when the answer is no longer waited for. The request
// still stands, and the window will take it.
func (p *Pending) StopListening() {
	p.desk.mu.Lock()
	defer p.desk.mu.Unlock()
	delete(p.desk.open, p.id)
}

// Withdraw is called when the request itself no longer stands: the window is
// not handed it any more.
func (p *Pending) Withdraw() {
	p.StopListening()
	p.desk.mu.Lock()
	defer p.desk.mu.Unlock()
	for index, asked := range p.desk.waiting {
		if asked.ID == p.id {
			p.desk.waiting = append(p.desk.waiting[:index], p.desk.waiting[index+1:]...)
			return
		}
	}
}

// Take hands the window every request not yet taken. Never nil, so it reaches
// the window as a list.
func (d *Desk) Take() []Asked {
	d.mu.Lock()
	defer d.mu.Unlock()
	taken := append([]Asked{}, d.waiting...)
	d.waiting = nil
	return taken
}

// Reply is the window's answer. One for a request nobody waits on is dropped.
func (d *Desk) Reply(id int, answer Answer) {
	if asking := d.find(id); asking != nil {
		select {
		case asking.answer <- answer:
		default: // answered already
		}
	}
}

// DocumentClosed says the document a request opened has been closed, and where
// it was: it may have been renamed since. It is false when nobody waits on it any
// more, the command having been ended.
func (d *Desk) DocumentClosed(id int, path string) bool {
	asking := d.find(id)
	if asking == nil {
		return false
	}
	select {
	case asking.closed <- path:
	default: // told already
	}
	return true
}

func (d *Desk) find(id int) *asking {
	d.mu.Lock()
	defer d.mu.Unlock()
	return d.open[id]
}
