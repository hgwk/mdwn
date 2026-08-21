package workspace

import (
	"path/filepath"
	"sort"
	"strings"
)

func addFolderSnapshot(snapshot Snapshot, parent string, entry Entry) (Snapshot, bool) {
	return addSnapshotEntry(snapshot, parent, entry)
}

func addSnapshotEntry(snapshot Snapshot, parent string, entry Entry) (Snapshot, bool) {
	snapshot.Tree = cloneEntries(snapshot.Tree)
	if parent == snapshot.Path {
		snapshot.Tree = append(snapshot.Tree, entry)
		sortWorkspaceEntries(snapshot.Tree)
		return snapshot, true
	}
	return snapshot, insertSnapshotEntry(snapshot.Tree, parent, entry)
}

func moveSnapshotEntry(snapshot Snapshot, oldPath, newPath string) (Snapshot, bool) {
	snapshot.Tree = cloneEntries(snapshot.Tree)
	remaining, moved, found := takeSnapshotEntry(snapshot.Tree, oldPath)
	if !found {
		return snapshot, false
	}
	snapshot.Tree = remaining
	remapSnapshotEntry(&moved, oldPath, newPath, snapshot.Path)
	parent := filepath.Dir(newPath)
	if parent == snapshot.Path {
		snapshot.Tree = append(snapshot.Tree, moved)
		sortWorkspaceEntries(snapshot.Tree)
		return snapshot, true
	}
	return snapshot, insertSnapshotEntry(snapshot.Tree, parent, moved)
}

func removeSnapshotEntry(snapshot Snapshot, path string) (Snapshot, bool) {
	snapshot.Tree = cloneEntries(snapshot.Tree)
	remaining, _, found := takeSnapshotEntry(snapshot.Tree, path)
	snapshot.Tree = remaining
	return snapshot, found
}

func patchSnapshotLabel(entries []Entry, path string, label int) bool {
	for index := range entries {
		if entries[index].Path == path {
			entries[index].Label = label
			return true
		}
		if patchSnapshotLabel(entries[index].Children, path, label) {
			return true
		}
	}
	return false
}

func takeSnapshotEntry(entries []Entry, path string) ([]Entry, Entry, bool) {
	for index := range entries {
		if entries[index].Path == path {
			moved := entries[index]
			return append(entries[:index], entries[index+1:]...), moved, true
		}
		children, moved, found := takeSnapshotEntry(entries[index].Children, path)
		if found {
			entries[index].Children = children
			return entries, moved, true
		}
	}
	return entries, Entry{}, false
}

func insertSnapshotEntry(entries []Entry, parent string, entry Entry) bool {
	for index := range entries {
		if entries[index].IsDir && entries[index].Path == parent {
			entries[index].Children = append(entries[index].Children, entry)
			sortWorkspaceEntries(entries[index].Children)
			return true
		}
		if insertSnapshotEntry(entries[index].Children, parent, entry) {
			return true
		}
	}
	return false
}

func remapSnapshotEntry(entry *Entry, oldPath, newPath, root string) {
	relative, _ := filepath.Rel(oldPath, entry.Path)
	entry.Path = newPath
	if relative != "." {
		entry.Path = filepath.Join(newPath, relative)
	}
	entry.Relative = relativeEntryPath(root, entry.Path)
	if relative == "." {
		entry.Name = filepath.Base(newPath)
	}
	for index := range entry.Children {
		remapSnapshotEntry(&entry.Children[index], oldPath, newPath, root)
	}
}

func relativeEntryPath(root, path string) string {
	relative, _ := filepath.Rel(root, path)
	return relative
}

func cloneEntries(entries []Entry) []Entry {
	cloned := append([]Entry(nil), entries...)
	for index := range cloned {
		cloned[index].Children = cloneEntries(cloned[index].Children)
	}
	return cloned
}

func cloneSnapshot(snapshot Snapshot) Snapshot {
	snapshot.Tree = cloneEntries(snapshot.Tree)
	return snapshot
}

func sortWorkspaceEntries(entries []Entry) {
	sort.Slice(entries, func(i, j int) bool {
		if entries[i].IsDir != entries[j].IsDir {
			return entries[i].IsDir
		}
		left, right := strings.ToLower(entries[i].Name), strings.ToLower(entries[j].Name)
		if left == right {
			return entries[i].Name < entries[j].Name
		}
		return left < right
	})
}
