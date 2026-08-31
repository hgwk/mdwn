package main

import (
	"go/ast"
	"go/parser"
	"go/token"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"testing"
)

// Every event the backend emits has to be listened for on the other side, and
// the name is a bare string on both - written once in Go and again in
// TypeScript, matched by eye.
//
// Nothing held them together, and the quiet one is the worst of the three.
// Closing the window is vetoed until the frontend answers "mdwn:before-close"
// by calling QuitApplication, so a listener that is deleted, or a name that is
// renamed on one side only, does not fail anything visible: it leaves an app
// that cannot be quit. app.tsx, where two of the three are subscribed, has no
// test of its own at all.
func TestEveryEventTheBackendEmitsIsListenedFor(t *testing.T) {
	emitted := map[string]string{}
	set := token.NewFileSet()
	sources, err := filepath.Glob("*.go")
	if err != nil {
		t.Fatal(err)
	}
	for _, source := range sources {
		if strings.HasSuffix(source, "_test.go") {
			continue
		}
		file, err := parser.ParseFile(set, source, nil, 0)
		if err != nil {
			t.Fatal(err)
		}
		ast.Inspect(file, func(node ast.Node) bool {
			call, ok := node.(*ast.CallExpr)
			if !ok || len(call.Args) < 2 {
				return true
			}
			selector, ok := call.Fun.(*ast.SelectorExpr)
			if !ok || selector.Sel.Name != "EventsEmit" {
				return true
			}
			name, ok := call.Args[1].(*ast.BasicLit)
			if !ok || name.Kind != token.STRING {
				return true
			}
			if unquoted, err := strconv.Unquote(name.Value); err == nil {
				emitted[unquoted] = source
			}
			return true
		})
	}
	if len(emitted) == 0 {
		t.Fatal("found no emitted events, so this checks nothing")
	}

	frontend := readFrontendSources(t)
	for name, source := range emitted {
		if !strings.Contains(frontend, `EventsOn("`+name+`"`) {
			t.Errorf("%s emits %q and nothing in frontend/src listens for it", source, name)
		}
	}
}

func readFrontendSources(t *testing.T) string {
	t.Helper()
	var all strings.Builder
	err := filepath.Walk("frontend/src", func(path string, info os.FileInfo, err error) error {
		if err != nil || info.IsDir() {
			return err
		}
		if !strings.HasSuffix(path, ".ts") && !strings.HasSuffix(path, ".tsx") {
			return nil
		}
		// A test may name an event while mocking it away, which would answer for
		// a listener that is not there.
		if strings.Contains(path, ".test.") || strings.Contains(path, "test-support") {
			return nil
		}
		body, err := os.ReadFile(path)
		if err != nil {
			return err
		}
		all.Write(body)
		return nil
	})
	if err != nil {
		t.Fatal(err)
	}
	return all.String()
}
