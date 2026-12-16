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

