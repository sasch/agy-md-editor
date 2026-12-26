export namespace calendar {
	
	export class Attendee {
	    name: string;
	    email: string;
	    status: string;
	    role: string;
	
	    static createFrom(source: any = {}) {
	        return new Attendee(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.name = source["name"];
	        this.email = source["email"];
	        this.status = source["status"];
	        this.role = source["role"];
	    }
	}
	export class CalendarEvent {
	    id: string;
	    uid: string;
	    calendarId: string;
	    calendarName: string;
	    calendarColor: string;
	    title: string;
	    start: string;
	    end: string;
	    startDate: string;
	    endDate: string;
	    allDay: boolean;
	    location: string;
	    organizer: string;
	    attendees: Attendee[];
	    description: string;
	    meetingLink: string;
	    eventLink: string;
	    status: string;
	    responseStatus: string;
	    isRecurring: boolean;
	
	    static createFrom(source: any = {}) {
	        return new CalendarEvent(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.id = source["id"];
	        this.uid = source["uid"];
	        this.calendarId = source["calendarId"];
	        this.calendarName = source["calendarName"];
	        this.calendarColor = source["calendarColor"];
	        this.title = source["title"];
	        this.start = source["start"];
	        this.end = source["end"];
	        this.startDate = source["startDate"];
	        this.endDate = source["endDate"];
	        this.allDay = source["allDay"];
	        this.location = source["location"];
	        this.organizer = source["organizer"];
	        this.attendees = this.convertValues(source["attendees"], Attendee);
	        this.description = source["description"];
	        this.meetingLink = source["meetingLink"];
	        this.eventLink = source["eventLink"];
	        this.status = source["status"];
	        this.responseStatus = source["responseStatus"];
	        this.isRecurring = source["isRecurring"];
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
	export class FeedStatus {
	    calendarId: string;
	    lastSynced: string;
	    error: string;
	    eventCount: number;
	    fromCache: boolean;
	
	    static createFrom(source: any = {}) {
	        return new FeedStatus(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.calendarId = source["calendarId"];
	        this.lastSynced = source["lastSynced"];
	        this.error = source["error"];
	        this.eventCount = source["eventCount"];
	        this.fromCache = source["fromCache"];
	    }
	}
	export class SyncResult {
	    events: CalendarEvent[];
	    statuses: FeedStatus[];
	    syncedAt: string;
	
	    static createFrom(source: any = {}) {
	        return new SyncResult(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.events = this.convertValues(source["events"], CalendarEvent);
	        this.statuses = this.convertValues(source["statuses"], FeedStatus);
	        this.syncedAt = source["syncedAt"];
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

export namespace config {
	
	export class CalendarSource {
	    id: string;
	    name: string;
	    kind: string;
	    location: string;
	    color: string;
	    enabled: boolean;
	    email?: string;
	
	    static createFrom(source: any = {}) {
	        return new CalendarSource(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.id = source["id"];
	        this.name = source["name"];
	        this.kind = source["kind"];
	        this.location = source["location"];
	        this.color = source["color"];
	        this.enabled = source["enabled"];
	        this.email = source["email"];
	    }
	}

}

export namespace git {
	
	export class GitCommitFile {
	    status: string;
	    path: string;
	
	    static createFrom(source: any = {}) {
	        return new GitCommitFile(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.status = source["status"];
	        this.path = source["path"];
	    }
	}
	export class GitCommitDetail {
	    hash: string;
	    body: string;
	    files: GitCommitFile[];
	
	    static createFrom(source: any = {}) {
	        return new GitCommitDetail(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.hash = source["hash"];
	        this.body = source["body"];
	        this.files = this.convertValues(source["files"], GitCommitFile);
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
	
	export class GitCommitNode {
	    hash: string;
	    shortHash: string;
	    parents: string[];
	    author: string;
	    date: string;
	    relDate: string;
	    subject: string;
	    branches: string[];
	    tags: string[];
	    isHead: boolean;
	
	    static createFrom(source: any = {}) {
	        return new GitCommitNode(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.hash = source["hash"];
	        this.shortHash = source["shortHash"];
	        this.parents = source["parents"];
	        this.author = source["author"];
	        this.date = source["date"];
	        this.relDate = source["relDate"];
	        this.subject = source["subject"];
	        this.branches = source["branches"];
	        this.tags = source["tags"];
	        this.isHead = source["isHead"];
	    }
	}
	export class GitHistory {
	    commits: GitCommitNode[];
	    hasMore: boolean;
	    branches: string[];
	    tags: string[];
	
	    static createFrom(source: any = {}) {
	        return new GitHistory(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.commits = this.convertValues(source["commits"], GitCommitNode);
	        this.hasMore = source["hasMore"];
	        this.branches = source["branches"];
	        this.tags = source["tags"];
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
	export class GitStatus {
	    isRepo: boolean;
	    branch: string;
	    remoteUrl: string;
	    workspaceEmpty: boolean;
	    clean: boolean;
	    modified: string[];
	    staged: string[];
	    untracked: string[];
	    ahead: number;
	    behind: number;
	
	    static createFrom(source: any = {}) {
	        return new GitStatus(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.isRepo = source["isRepo"];
	        this.branch = source["branch"];
	        this.remoteUrl = source["remoteUrl"];
	        this.workspaceEmpty = source["workspaceEmpty"];
	        this.clean = source["clean"];
	        this.modified = source["modified"];
	        this.staged = source["staged"];
	        this.untracked = source["untracked"];
	        this.ahead = source["ahead"];
	        this.behind = source["behind"];
	    }
	}

}

export namespace main {
	
	export class CalendarNoteResult {
	    path: string;
	    created: boolean;
	
	    static createFrom(source: any = {}) {
	        return new CalendarNoteResult(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.path = source["path"];
	        this.created = source["created"];
	    }
	}
	export class StartupState {
	    hasWorkspace: boolean;
	    needsSetup: boolean;
	    missingLastWorkspace: string;
	    defaultBrowseDir: string;
	    validRecent: string[];
	
	    static createFrom(source: any = {}) {
	        return new StartupState(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.hasWorkspace = source["hasWorkspace"];
	        this.needsSetup = source["needsSetup"];
	        this.missingLastWorkspace = source["missingLastWorkspace"];
	        this.defaultBrowseDir = source["defaultBrowseDir"];
	        this.validRecent = source["validRecent"];
	    }
	}

}

export namespace people {
	
	export class CoMention {
	    personPath: string;
	    personName: string;
	    role: string;
	    org: string;
	    sharedNotes: string[];
	    weight: number;
	
	    static createFrom(source: any = {}) {
	        return new CoMention(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.personPath = source["personPath"];
	        this.personName = source["personName"];
	        this.role = source["role"];
	        this.org = source["org"];
	        this.sharedNotes = source["sharedNotes"];
	        this.weight = source["weight"];
	    }
	}
	export class GraphEdge {
	    source: string;
	    target: string;
	    weight: number;
	    sharedNotes: string[];
	
	    static createFrom(source: any = {}) {
	        return new GraphEdge(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.source = source["source"];
	        this.target = source["target"];
	        this.weight = source["weight"];
	        this.sharedNotes = source["sharedNotes"];
	    }
	}
	export class GraphNode {
	    id: string;
	    name: string;
	    role: string;
	    org: string;
	    tags: string[];
	    mentionCount: number;
	    openTaskCount: number;
	
	    static createFrom(source: any = {}) {
	        return new GraphNode(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.id = source["id"];
	        this.name = source["name"];
	        this.role = source["role"];
	        this.org = source["org"];
	        this.tags = source["tags"];
	        this.mentionCount = source["mentionCount"];
	        this.openTaskCount = source["openTaskCount"];
	    }
	}
	export class Person {
	    path: string;
	    name: string;
	    role: string;
	    org: string;
	    email: string;
	    aliases: string[];
	    tags: string[];
	    mentionCount: number;
	    noteCount: number;
	    openTaskCount: number;
	    doneTaskCount: number;
	    lastMentioned: string;
	
	    static createFrom(source: any = {}) {
	        return new Person(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.path = source["path"];
	        this.name = source["name"];
	        this.role = source["role"];
	        this.org = source["org"];
	        this.email = source["email"];
	        this.aliases = source["aliases"];
	        this.tags = source["tags"];
	        this.mentionCount = source["mentionCount"];
	        this.noteCount = source["noteCount"];
	        this.openTaskCount = source["openTaskCount"];
	        this.doneTaskCount = source["doneTaskCount"];
	        this.lastMentioned = source["lastMentioned"];
	    }
	}
	export class PeopleIndex {
	    folder: string;
	    people: Person[];
	    nodes: GraphNode[];
	    edges: GraphEdge[];
	    totalMentions: number;
	    totalOpenTasks: number;
	
	    static createFrom(source: any = {}) {
	        return new PeopleIndex(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.folder = source["folder"];
	        this.people = this.convertValues(source["people"], Person);
	        this.nodes = this.convertValues(source["nodes"], GraphNode);
	        this.edges = this.convertValues(source["edges"], GraphEdge);
	        this.totalMentions = source["totalMentions"];
	        this.totalOpenTasks = source["totalOpenTasks"];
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
	
	export class PersonMention {
	    notePath: string;
	    noteTitle: string;
	    lineNumber: number;
	    lineText: string;
	    section: string;
	    isTask: boolean;
	    taskDone: boolean;
	    noteModTime: string;
	
	    static createFrom(source: any = {}) {
	        return new PersonMention(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.notePath = source["notePath"];
	        this.noteTitle = source["noteTitle"];
	        this.lineNumber = source["lineNumber"];
	        this.lineText = source["lineText"];
	        this.section = source["section"];
	        this.isTask = source["isTask"];
	        this.taskDone = source["taskDone"];
	        this.noteModTime = source["noteModTime"];
	    }
	}
	export class PersonDetail {
	    person: Person;
	    mentions: PersonMention[];
	    tasks: PersonMention[];
	    coMentions: CoMention[];
	
	    static createFrom(source: any = {}) {
	        return new PersonDetail(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.person = this.convertValues(source["person"], Person);
	        this.mentions = this.convertValues(source["mentions"], PersonMention);
	        this.tasks = this.convertValues(source["tasks"], PersonMention);
	        this.coMentions = this.convertValues(source["coMentions"], CoMention);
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
	export class PersonInput {
	    name: string;
	    role: string;
	    org: string;
	    email: string;
	    aliases: string[];
	    tags: string[];
	
	    static createFrom(source: any = {}) {
	        return new PersonInput(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.name = source["name"];
	        this.role = source["role"];
	        this.org = source["org"];
	        this.email = source["email"];
	        this.aliases = source["aliases"];
	        this.tags = source["tags"];
	    }
	}

}

export namespace search {
	
	export class SearchMatch {
	    lineNumber: number;
	    lineContent: string;
	
	    static createFrom(source: any = {}) {
	        return new SearchMatch(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.lineNumber = source["lineNumber"];
	        this.lineContent = source["lineContent"];
	    }
	}
	export class SearchResult {
	    path: string;
	    matches: SearchMatch[];
	
	    static createFrom(source: any = {}) {
	        return new SearchResult(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.path = source["path"];
	        this.matches = this.convertValues(source["matches"], SearchMatch);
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

export namespace tasks {
	
	export class TaskPersonRef {
	    path: string;
	    name: string;
	
	    static createFrom(source: any = {}) {
	        return new TaskPersonRef(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.path = source["path"];
	        this.name = source["name"];
	    }
	}
	export class TaskItem {
	    id: string;
	    notePath: string;
	    noteTitle: string;
	    folder: string;
	    lineNumber: number;
	    rawLine: string;
	    text: string;
	    section: string;
	    done: boolean;
	    dueDate: string;
	    priority: string;
	    tags: string[];
	    people: TaskPersonRef[];
	    indentLevel: number;
	    parentLine: number;
	    parentText: string;
	    noteModTime: string;
	
	    static createFrom(source: any = {}) {
	        return new TaskItem(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.id = source["id"];
	        this.notePath = source["notePath"];
	        this.noteTitle = source["noteTitle"];
	        this.folder = source["folder"];
	        this.lineNumber = source["lineNumber"];
	        this.rawLine = source["rawLine"];
	        this.text = source["text"];
	        this.section = source["section"];
	        this.done = source["done"];
	        this.dueDate = source["dueDate"];
	        this.priority = source["priority"];
	        this.tags = source["tags"];
	        this.people = this.convertValues(source["people"], TaskPersonRef);
	        this.indentLevel = source["indentLevel"];
	        this.parentLine = source["parentLine"];
	        this.parentText = source["parentText"];
	        this.noteModTime = source["noteModTime"];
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
	
	export class TasksIndex {
	    tasks: TaskItem[];
	    totalCount: number;
	    openCount: number;
	    doneCount: number;
	    overdueCount: number;
	    dueTodayCount: number;
	    folders: string[];
	    tags: string[];
	    excludedFolders: string[];
	
	    static createFrom(source: any = {}) {
	        return new TasksIndex(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.tasks = this.convertValues(source["tasks"], TaskItem);
	        this.totalCount = source["totalCount"];
	        this.openCount = source["openCount"];
	        this.doneCount = source["doneCount"];
	        this.overdueCount = source["overdueCount"];
	        this.dueTodayCount = source["dueTodayCount"];
	        this.folders = source["folders"];
	        this.tags = source["tags"];
	        this.excludedFolders = source["excludedFolders"];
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

export namespace updater {
	
	export class UpdateInfo {
	    currentVersion: string;
	    latestVersion: string;
	    updateAvailable: boolean;
	    releaseNotes: string;
	    releaseUrl: string;
	    downloadUrl: string;
	    assetName: string;
	    assetSize: number;
	
	    static createFrom(source: any = {}) {
	        return new UpdateInfo(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.currentVersion = source["currentVersion"];
	        this.latestVersion = source["latestVersion"];
	        this.updateAvailable = source["updateAvailable"];
	        this.releaseNotes = source["releaseNotes"];
	        this.releaseUrl = source["releaseUrl"];
	        this.downloadUrl = source["downloadUrl"];
	        this.assetName = source["assetName"];
	        this.assetSize = source["assetSize"];
	    }
	}

}

export namespace workspace {
	
	export class PinnedNote {
	    path: string;
	    label?: string;
	    pinnedAt?: string;
	
	    static createFrom(source: any = {}) {
	        return new PinnedNote(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.path = source["path"];
	        this.label = source["label"];
	        this.pinnedAt = source["pinnedAt"];
	    }
	}
	export class BookmarkItem {
	    path: string;
	    isDir: boolean;
	    label?: string;
	
	    static createFrom(source: any = {}) {
	        return new BookmarkItem(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.path = source["path"];
	        this.isDir = source["isDir"];
	        this.label = source["label"];
	    }
	}
	export class BookmarkGroup {
	    id: string;
	    name: string;
	    color?: string;
	    items: BookmarkItem[];
	
	    static createFrom(source: any = {}) {
	        return new BookmarkGroup(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.id = source["id"];
	        this.name = source["name"];
	        this.color = source["color"];
	        this.items = this.convertValues(source["items"], BookmarkItem);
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
	export class BookmarksData {
	    version: number;
	    pinned: PinnedNote[];
	    groups: BookmarkGroup[];
	
	    static createFrom(source: any = {}) {
	        return new BookmarksData(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.version = source["version"];
	        this.pinned = this.convertValues(source["pinned"], PinnedNote);
	        this.groups = this.convertValues(source["groups"], BookmarkGroup);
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
	export class FileNode {
	    name: string;
	    path: string;
	    isDir: boolean;
	    size?: number;
	    modTime?: string;
	    children?: FileNode[];
	
	    static createFrom(source: any = {}) {
	        return new FileNode(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.name = source["name"];
	        this.path = source["path"];
	        this.isDir = source["isDir"];
	        this.size = source["size"];
	        this.modTime = source["modTime"];
	        this.children = this.convertValues(source["children"], FileNode);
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
	export class MoveResult {
	    oldPath: string;
	    newPath: string;
	    isDir: boolean;
	    updatedFiles: string[];
	    updatedLinks: number;
	
	    static createFrom(source: any = {}) {
	        return new MoveResult(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.oldPath = source["oldPath"];
	        this.newPath = source["newPath"];
	        this.isDir = source["isDir"];
	        this.updatedFiles = source["updatedFiles"];
	        this.updatedLinks = source["updatedLinks"];
	    }
	}

}

