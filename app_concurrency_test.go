package main

import (
	"go/ast"
	"go/parser"
	"go/token"
	"testing"
)

// The workspace service keeps its state in plain fields and a map, with no lock
// of its own. Every method that reaches it is expected to take workspaceMu
// first, and today every one does - checked by reading them. Nothing held the
// next one to it, and the failure is not a wrong answer but a crash: two
// goroutines writing that map is fatal to the process, and Wails calls these
// from whatever goroutine the request arrives on.
//
// OpenWorkspace and OpenFile touch no shared state on purpose. They build a
// throwaway service so that picking a folder, or Finder handing over a file,
// cannot disturb the workspace already open before the reader has answered the
// unsaved prompt. Their comments say so; this makes it a rule rather than a
// habit.
func TestEveryMethodThatTouchesTheWorkspaceLocksIt(t *testing.T) {
	var declarations []ast.Decl
	for _, name := range []string{"app.go", "app_search.go", "app_document_reads.go", "app_commands.go"} {
		file, err := parser.ParseFile(token.NewFileSet(), name, nil, 0)
		if err != nil {
			t.Fatal(err)
		}
		declarations = append(declarations, file.Decls...)
	}
	for _, declaration := range declarations {
		method, ok := declaration.(*ast.FuncDecl)
		if !ok || method.Recv == nil || method.Body == nil {
			continue
		}
		touches, locks := false, false
		ast.Inspect(method.Body, func(node ast.Node) bool {
			selector, ok := node.(*ast.SelectorExpr)
			if !ok {
				return true
			}
			receiver, ok := selector.X.(*ast.Ident)
			if ok && receiver.Name == "a" && selector.Sel.Name == "workspace" {
				touches = true
			}
			if selector.Sel.Name == "workspaceMu" {
				locks = true
			}
			return true
		})
		if touches && !locks {
			t.Errorf("%s reaches the shared workspace without taking workspaceMu", method.Name.Name)
		}
	}
}
