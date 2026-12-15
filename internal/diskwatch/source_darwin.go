package diskwatch

import (
	"strings"
	"time"

	"github.com/fsnotify/fsevents"
)

// startSource uses FSEvents, which watches a whole tree through one stream.
// kqueue, which fsnotify uses on macOS, holds a descriptor open for every file
// in every folder watched - tens of thousands for a large notes folder.
func startSource(root string, changed func(path string)) (func(), error) {
	stream := &fsevents.EventStream{
		Paths:   []string{root},
		Latency: 50 * time.Millisecond,
		// FileEvents reports changes to files and not only to their folders;
		// WatchRoot also reports the folder itself being moved or removed.
		Flags: fsevents.FileEvents | fsevents.WatchRoot,
	}
	if err := stream.Start(); err != nil {
		return nil, err
	}
	done := make(chan struct{})
	go func() {
		for {
			select {
			case <-done:
				return
			case events := <-stream.Events:
				for _, event := range events {
					// FSEvents names paths without the leading slash.
					changed("/" + strings.TrimPrefix(event.Path, "/"))
				}
			}
		}
	}()
	return func() {
		close(done)
		stream.Stop()
	}, nil
}
