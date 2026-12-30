export namespace cli {
	
	export class Place {
	    name: string;
	    path: string;
	    state: string;
	
	    static createFrom(source: any = {}) {
	        return new Place(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.name = source["name"];
	        this.path = source["path"];
	        this.state = source["state"];
	    }
	}
	export class Setup {
	    command: Place;
	    binary: string;
	    leadsTo: string;
	    warning: string;
	    guide: Place[];
	
	    static createFrom(source: any = {}) {
	        return new Setup(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.command = this.convertValues(source["command"], Place);
	        this.binary = source["binary"];
	        this.leadsTo = source["leadsTo"];
	        this.warning = source["warning"];
	        this.guide = this.convertValues(source["guide"], Place);
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class TerminalCommand {
	    onPath: boolean;
	    runs: string;
	
	    static createFrom(source: any = {}) {
	        return new TerminalCommand(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.onPath = source["onPath"];
	        this.runs = source["runs"];
	    }
	}

}

export namespace control {
	
	export class SelectionText {
	    path: string;
	    startLine: number;
	    endLine: number;
	    text: string;
	    unsaved: boolean;
	    otherVersion?: boolean;
	
	    static createFrom(source: any = {}) {
	        return new SelectionText(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.path = source["path"];
	        this.startLine = source["startLine"];
	        this.endLine = source["endLine"];
	        this.text = source["text"];
	        this.unsaved = source["unsaved"];
	        this.otherVersion = source["otherVersion"];
	    }
	}
	export class Tab {
	    path: string;
	    active: boolean;
	    save: string;
	    problem?: string;
	
	    static createFrom(source: any = {}) {
	        return new Tab(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.path = source["path"];
	        this.active = source["active"];
	        this.save = source["save"];
	        this.problem = source["problem"];
	    }
	}
	export class State {
	    running: boolean;
	    workspace: string;
	    document: string;
	    comparing?: string[];
	    line: number;
	    selectionStart: number;
	    selectionEnd: number;
	    tabs: Tab[];
	
	    static createFrom(source: any = {}) {
	        return new State(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.running = source["running"];
	        this.workspace = source["workspace"];
	        this.document = source["document"];
	        this.comparing = source["comparing"];
	        this.line = source["line"];
	        this.selectionStart = source["selectionStart"];
	        this.selectionEnd = source["selectionEnd"];
	        this.tabs = this.convertValues(source["tabs"], Tab);
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class LineChange {
	    line: number;
	    lines: number;
	    removed: number;
	
	    static createFrom(source: any = {}) {
	        return new LineChange(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.line = source["line"];
	        this.lines = source["lines"];
	        this.removed = source["removed"];
	    }
	}
	export class Outcome {
	    path: string;
	    changed: boolean;
	    unreadable: boolean;
	    changes: LineChange[];
	
	    static createFrom(source: any = {}) {
	        return new Outcome(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.path = source["path"];
	        this.changed = source["changed"];
	        this.unreadable = source["unreadable"];
	        this.changes = this.convertValues(source["changes"], LineChange);
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class Answer {
	    failure?: string;
	    path?: string;
	    line?: number;
	    closed?: boolean;
	    outcome?: Outcome;
	    state?: State;
	    selection?: SelectionText;
	
	    static createFrom(source: any = {}) {
	        return new Answer(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.failure = source["failure"];
	        this.path = source["path"];
	        this.line = source["line"];
	        this.closed = source["closed"];
	        this.outcome = this.convertValues(source["outcome"], Outcome);
	        this.state = this.convertValues(source["state"], State);
	        this.selection = this.convertValues(source["selection"], SelectionText);
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class Text {
	    path: string;
	    content: string;
	    gone?: boolean;
	
	    static createFrom(source: any = {}) {
	        return new Text(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.path = source["path"];
	        this.content = source["content"];
	        this.gone = source["gone"];
	    }
	}
	export class Asked {
	    id: number;
	    command: string;
	    path?: string;
	    isDir?: boolean;
	    line?: number;
	    wait?: boolean;
	    note?: string;
	    from?: string;
	    other?: string;
	    texts?: Text[];
	
	    static createFrom(source: any = {}) {
	        return new Asked(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.id = source["id"];
	        this.command = source["command"];
	        this.path = source["path"];
	        this.isDir = source["isDir"];
	        this.line = source["line"];
	        this.wait = source["wait"];
	        this.note = source["note"];
	        this.from = source["from"];
	        this.other = source["other"];
	        this.texts = this.convertValues(source["texts"], Text);
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	
	
	
	
	

}

export namespace main {
	
	export class ChosenLanguage {
	    language: string;
	    available: boolean;
	
	    static createFrom(source: any = {}) {
	        return new ChosenLanguage(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.language = source["language"];
	        this.available = source["available"];
	    }
	}

}

export namespace recovery {
	
	export class Copy {
	    id: string;
	    savedAt: number;
	    path: string;
	    workspace: string;
	    content: string;
	    version: string;
	    identity: string;
	    base?: string;
	    unopened?: boolean;
	
	    static createFrom(source: any = {}) {
	        return new Copy(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.id = source["id"];
	        this.savedAt = source["savedAt"];
	        this.path = source["path"];
	        this.workspace = source["workspace"];
	        this.content = source["content"];
	        this.version = source["version"];
	        this.identity = source["identity"];
	        this.base = source["base"];
	        this.unopened = source["unopened"];
	    }
	}
	export class Edit {
	    path: string;
	    workspace: string;
	    content: string;
	    version: string;
	    identity: string;
	    base?: string;
	    unopened?: boolean;
	
	    static createFrom(source: any = {}) {
	        return new Edit(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.path = source["path"];
	        this.workspace = source["workspace"];
	        this.content = source["content"];
	        this.version = source["version"];
	        this.identity = source["identity"];
	        this.base = source["base"];
	        this.unopened = source["unopened"];
	    }
	}
	export class Listing {
	    copies: Copy[];
	    damaged: number;
	    unreadable: number;
	    folder: string;
	
	    static createFrom(source: any = {}) {
	        return new Listing(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.copies = this.convertValues(source["copies"], Copy);
	        this.damaged = source["damaged"];
	        this.unreadable = source["unreadable"];
	        this.folder = source["folder"];
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class Original {
	    content: string;
	    readable: boolean;
	    missing: boolean;
	
	    static createFrom(source: any = {}) {
	        return new Original(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.content = source["content"];
	        this.readable = source["readable"];
	        this.missing = source["missing"];
	    }
	}

}

export namespace terminal {
	
	export class Pane {
	    id: string;
	    program: string;
	    title: string;
	    place: string;
	
	    static createFrom(source: any = {}) {
	        return new Pane(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.id = source["id"];
	        this.program = source["program"];
	        this.title = source["title"];
	        this.place = source["place"];
	    }
	}

}

export namespace versions {
	
	export class Version {
	    id: string;
	    modifiedAt: number;
	
	    static createFrom(source: any = {}) {
	        return new Version(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.id = source["id"];
	        this.modifiedAt = source["modifiedAt"];
	    }
	}

}

export namespace workspace {
	
	export class Entry {
	    name: string;
	    path: string;
	    relative: string;
	    isDir: boolean;
	    label: number;
	    identity?: string;
	    created?: string;
	    modified?: number;
	    outside?: string;
	    children?: Entry[];
	
	    static createFrom(source: any = {}) {
	        return new Entry(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.name = source["name"];
	        this.path = source["path"];
	        this.relative = source["relative"];
	        this.isDir = source["isDir"];
	        this.label = source["label"];
	        this.identity = source["identity"];
	        this.created = source["created"];
	        this.modified = source["modified"];
	        this.outside = source["outside"];
	        this.children = this.convertValues(source["children"], Entry);
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class Snapshot {
	    name: string;
	    path: string;
	    tree: Entry[];
	    identity?: string;
	    skippedLinks?: number;
	    unreadableFolders?: number;
	    skippedEntries?: number;
	
	    static createFrom(source: any = {}) {
	        return new Snapshot(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.name = source["name"];
	        this.path = source["path"];
	        this.tree = this.convertValues(source["tree"], Entry);
	        this.identity = source["identity"];
	        this.skippedLinks = source["skippedLinks"];
	        this.unreadableFolders = source["unreadableFolders"];
	        this.skippedEntries = source["skippedEntries"];
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class CreateFolderResult {
	    workspace: Snapshot;
	    path: string;
	    identity?: string;
	    applied: boolean;
	    warning?: string;
	
	    static createFrom(source: any = {}) {
	        return new CreateFolderResult(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.workspace = this.convertValues(source["workspace"], Snapshot);
	        this.path = source["path"];
	        this.identity = source["identity"];
	        this.applied = source["applied"];
	        this.warning = source["warning"];
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class Document {
	    path: string;
	    name: string;
	    content: string;
	    version: string;
	    readOnly: boolean;
	    identity?: string;
	
	    static createFrom(source: any = {}) {
	        return new Document(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.path = source["path"];
	        this.name = source["name"];
	        this.content = source["content"];
	        this.version = source["version"];
	        this.readOnly = source["readOnly"];
	        this.identity = source["identity"];
	    }
	}
	export class DocumentMutationResult {
	    workspace: Snapshot;
	    document: Document;
	    identity?: string;
	    applied: boolean;
	    warning?: string;
	
	    static createFrom(source: any = {}) {
	        return new DocumentMutationResult(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.workspace = this.convertValues(source["workspace"], Snapshot);
	        this.document = this.convertValues(source["document"], Document);
	        this.identity = source["identity"];
	        this.applied = source["applied"];
	        this.warning = source["warning"];
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	
	export class EntryMutationResult {
	    workspace: Snapshot;
	    path: string;
	    applied: boolean;
	    warning?: string;
	
	    static createFrom(source: any = {}) {
	        return new EntryMutationResult(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.workspace = this.convertValues(source["workspace"], Snapshot);
	        this.path = source["path"];
	        this.applied = source["applied"];
	        this.warning = source["warning"];
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class OpenedFile {
	    workspace: Snapshot;
	    document: Document;
	    workspaceIdentity: string;
	    documentIdentity: string;
	
	    static createFrom(source: any = {}) {
	        return new OpenedFile(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.workspace = this.convertValues(source["workspace"], Snapshot);
	        this.document = this.convertValues(source["document"], Document);
	        this.workspaceIdentity = source["workspaceIdentity"];
	        this.documentIdentity = source["documentIdentity"];
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class OpenedWorkspace {
	    workspace: Snapshot;
	    workspaceIdentity: string;
	
	    static createFrom(source: any = {}) {
	        return new OpenedWorkspace(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.workspace = this.convertValues(source["workspace"], Snapshot);
	        this.workspaceIdentity = source["workspaceIdentity"];
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class RenameResult {
	    workspace: Snapshot;
	    oldPath: string;
	    newPath: string;
	    isDir: boolean;
	    applied: boolean;
	    warning?: string;
	
	    static createFrom(source: any = {}) {
	        return new RenameResult(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.workspace = this.convertValues(source["workspace"], Snapshot);
	        this.oldPath = source["oldPath"];
	        this.newPath = source["newPath"];
	        this.isDir = source["isDir"];
	        this.applied = source["applied"];
	        this.warning = source["warning"];
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class SearchMatch {
	    path: string;
	    relative: string;
	    name: string;
	    line: number;
	    text: string;
	
	    static createFrom(source: any = {}) {
	        return new SearchMatch(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.path = source["path"];
	        this.relative = source["relative"];
	        this.name = source["name"];
	        this.line = source["line"];
	        this.text = source["text"];
	    }
	}
	export class SearchOptions {
	    matchCase: boolean;
	    wholeWord: boolean;
	
	    static createFrom(source: any = {}) {
	        return new SearchOptions(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.matchCase = source["matchCase"];
	        this.wholeWord = source["wholeWord"];
	    }
	}
	export class SearchResult {
	    matches: SearchMatch[];
	    complete: boolean;
	    notDownloaded: number;
	
	    static createFrom(source: any = {}) {
	        return new SearchResult(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.matches = this.convertValues(source["matches"], SearchMatch);
	        this.complete = source["complete"];
	        this.notDownloaded = source["notDownloaded"];
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	
	export class TrashResult {
	    workspace: Snapshot;
	    path: string;
	    isDir: boolean;
	    applied: boolean;
	    warning?: string;
	
	    static createFrom(source: any = {}) {
	        return new TrashResult(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.workspace = this.convertValues(source["workspace"], Snapshot);
	        this.path = source["path"];
	        this.isDir = source["isDir"];
	        this.applied = source["applied"];
	        this.warning = source["warning"];
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class TrashSupport {
	    supported: boolean;
	    platform: string;
	    displayName: string;
	    recoverable: boolean;
	    reason?: string;
	
	    static createFrom(source: any = {}) {
	        return new TrashSupport(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.supported = source["supported"];
	        this.platform = source["platform"];
	        this.displayName = source["displayName"];
	        this.recoverable = source["recoverable"];
	        this.reason = source["reason"];
	    }
	}

}

