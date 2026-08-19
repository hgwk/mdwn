package workspace

type Entry struct {
	Name     string  `json:"name"`
	Path     string  `json:"path"`
	Relative string  `json:"relative"`
	IsDir    bool    `json:"isDir"`
	Label    int     `json:"label"`
	Children []Entry `json:"children,omitempty"`
}

type Snapshot struct {
	Name string  `json:"name"`
	Path string  `json:"path"`
	Tree []Entry `json:"tree"`
}

type Document struct {
	Path     string `json:"path"`
	Name     string `json:"name"`
	Content  string `json:"content"`
	Version  string `json:"version"`
	ReadOnly bool   `json:"readOnly"`
}

type OpenedFile struct {
	Workspace Snapshot `json:"workspace"`
	Document  Document `json:"document"`
}

type RenameResult struct {
	Workspace Snapshot `json:"workspace"`
	OldPath   string   `json:"oldPath"`
	NewPath   string   `json:"newPath"`
	IsDir     bool     `json:"isDir"`
}

type TrashResult struct {
	Workspace Snapshot `json:"workspace"`
	Path      string   `json:"path"`
	IsDir     bool     `json:"isDir"`
}

type TrashSupport struct {
	Supported   bool   `json:"supported"`
	Platform    string `json:"platform"`
	DisplayName string `json:"displayName"`
	Recoverable bool   `json:"recoverable"`
	Reason      string `json:"reason,omitempty"`
}
