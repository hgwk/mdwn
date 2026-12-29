package workspace

import (
	"fmt"
	"math/rand/v2"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"
)

// played is a document as the test knows it: where it is, and whether the last
// to write it was another program.
type played struct {
	path    string // from the outer folder
	outside bool
}

// play makes moves at random, MDWN's and another program's, between listings at
// random moments, and holds the marks to who wrote each document last.
type play struct {
	t         *testing.T
	random    *rand.Rand
	service   *Service
	outer     string
	open      string // "" for the outer folder, "in" for the one inside it
	documents []*played
	names     int
	log       []string
}

func (p *play) say(format string, values ...any) {
	p.log = append(p.log, fmt.Sprintf(format, values...))
}
func (p *play) must(err error) {
	p.t.Helper()
	if err != nil {
		p.t.Fatalf("%v\n%s", err, strings.Join(p.log, "\n"))
	}
}
func (p *play) at(path string) string { return filepath.Join(p.outer, path) }
func (p *play) newName() string {
	p.names++
	return fmt.Sprintf("d%d.md", p.names)
}

// one is a document in the open folder, or nil.
func (p *play) one() *played {
	var here []*played
	for _, document := range p.documents {
		if p.open == "" || strings.HasPrefix(document.path, p.open+"/") {
			here = append(here, document)
		}
	}
	if len(here) == 0 {
		return nil
	}
	return here[p.random.IntN(len(here))]
}

func (p *play) folder() string {
	if p.open != "" || p.random.IntN(2) == 0 {
		return "in"
	}
	return ""
}

func (p *play) step() {
	document := p.one()
	switch move := p.random.IntN(12); {
	case move == 0:
		p.say("refresh")
		snapshot, err := p.service.Refresh()
		p.must(err)
		p.check(snapshot)
	case move == 1:
		p.open = map[string]string{"": "in", "in": ""}[p.open]
		p.say("open %q", p.open)
		snapshot, err := p.service.Open(p.at(p.open))
		p.must(err)
		p.check(snapshot)
	case move == 2:
		created := &played{path: filepath.Join(p.folder(), p.newName())}
		p.say("MDWN makes %s", created.path)
		result, err := p.service.Create(p.at(filepath.Dir(created.path)), filepath.Base(created.path))
		p.must(err)
		p.documents = append(p.documents, created)
		p.check(result.Workspace)
	case move == 3:
		created := &played{path: filepath.Join(p.folder(), p.newName()), outside: true}
		p.say("another program makes %s", created.path)
		p.must(os.WriteFile(p.at(created.path), []byte("made"), 0o644))
		p.documents = append(p.documents, created)
	case document == nil:
	case move <= 6:
		p.say("MDWN saves %s", document.path)
		read, err := p.service.Read(p.at(document.path))
		p.must(err)
		_, err = p.service.Save(p.at(document.path), fmt.Sprintf("ours %d", len(p.log)), read.Version, read.Identity)
		p.must(err)
		document.outside = false
	case move <= 8:
		p.say("another program writes %s", document.path)
		text := []byte(fmt.Sprintf("theirs %d", len(p.log)))
		if p.random.IntN(2) == 0 {
			p.must(os.WriteFile(p.at(document.path), text, 0o644))
		} else {
			p.must(os.WriteFile(p.at("beside"), text, 0o644))
			p.must(os.Rename(p.at("beside"), p.at(document.path)))
		}
		document.outside = true
	case move <= 10:
		to := filepath.Join(filepath.Dir(document.path), p.newName())
		if move == 9 {
			p.say("MDWN renames %s to %s", document.path, to)
			read, err := p.service.Read(p.at(document.path))
			p.must(err)
			result, err := p.service.Rename(p.at(document.path), filepath.Base(to), read.Identity)
			p.must(err)
			document.path = to
			p.check(result.Workspace)
			return
		}
		p.say("another program renames %s to %s", document.path, to)
		p.must(os.Rename(p.at(document.path), p.at(to)))
		document.path = to
	default:
		p.say("another program deletes %s", document.path)
		p.must(os.Remove(p.at(document.path)))
		p.documents = slices.DeleteFunc(p.documents, func(each *played) bool { return each == document })
	}
}

func (p *play) check(snapshot Snapshot) {
	p.t.Helper()
	want := []string{}
	for _, document := range p.documents {
		if relative, err := filepath.Rel(filepath.Join(p.outer, p.open), p.at(document.path)); err == nil &&
			document.outside && !relativePathEscapes(relative) {
			want = append(want, relative)
		}
	}
	slices.Sort(want)
	if got := outsideIn(snapshot.Tree); !slices.Equal(got, want) {
		p.t.Fatalf("marked %q, want %q, after\n%s", got, want, strings.Join(p.log, "\n"))
	}
}

func TestMarksFollowWhoWroteLastWhateverTheOrder(t *testing.T) {
	for seed := range uint64(8) {
		t.Run(fmt.Sprint(seed), func(t *testing.T) {
			t.Parallel()
			root := resolvedTempDir(t)
			if seed%2 == 1 { // a folder opened through a link, as /tmp is
				link := filepath.Join(resolvedTempDir(t), "link")
				if err := os.Symlink(root, link); err != nil {
					t.Skip("no symbolic links here")
				}
				root = link
			}
			p := &play{t: t, random: rand.New(rand.NewPCG(seed, 7)), service: NewService(), outer: root}
			for index := range 6 {
				document := &played{path: filepath.Join([]string{"", "in"}[index%2], p.newName())}
				mustWrite(t, p.at(document.path), "before")
				p.documents = append(p.documents, document)
			}
			_, err := p.service.Open(p.at(""))
			p.must(err)
			// Both folders have been open once, so both have something to compare with.
			_, err = p.service.Open(p.at("in"))
			p.must(err)
			p.open = "in"
			for range 120 {
				p.step()
			}
			snapshot, err := p.service.Refresh()
			p.must(err)
			p.check(snapshot)
		})
	}
}
