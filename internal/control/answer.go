package control

import (
	"context"
	"time"
)

// How long the window has to answer before the caller is told it has not. An
// open can be waiting on the reader, who may be asked about unsaved changes, or
// be writing: the window gives them ten seconds to pause before it takes the
// folder away (PATIENCE_MS in frontend/src/lib/reader-typing.ts), and has to be
// heard after that.
var (
	stateTime = 3 * time.Second
	openTime  = 15 * time.Second
)

// Serve answers requests by putting them before the window.
func (d *Desk) Serve(ctx context.Context, request Request, reply func(Answer)) {
	switch request.Command {
	case Current, Selection:
		d.serveOnce(ctx, request, reply, stateTime, "MDWN did not answer in time; it may still be starting")
	case Diff:
		d.serveOnce(ctx, request, reply, openTime, "MDWN has not shown the comparison yet; it may still be starting")
	case Open:
		if !request.Wait {
			d.serveOnce(ctx, request, reply, openTime,
				"MDWN has not opened it yet; it may be asking about unsaved changes in its window")
			return
		}
		pending := d.Ask(request)
		defer pending.Withdraw()
		answer, err := pending.Answer(ctx)
		if err != nil {
			return
		}
		reply(answer)
		if answer.Failure != "" {
			return
		}
		if path, err := pending.Closed(ctx); err == nil {
			reply(Answer{Path: path, Closed: true})
		}
	default:
		// The command can be newer than the app that is running.
		reply(Answer{Failure: "the running MDWN does not know this command; quit it and open it again"})
	}
}

func (d *Desk) serveOnce(ctx context.Context, request Request, reply func(Answer), limit time.Duration, late string) {
	limited, cancel := context.WithTimeout(ctx, limit)
	defer cancel()
	pending := d.Ask(request)
	answer, err := pending.Answer(limited)
	if err != nil && ctx.Err() == nil && request.Command != Current && request.Command != Selection {
		// Late, not refused: a slow start or a question to the reader.
		pending.StopListening()
	} else {
		pending.Withdraw()
	}
	if err != nil {
		answer = Answer{Failure: late}
	}
	reply(answer)
}
