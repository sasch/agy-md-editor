export interface FileNode {
  name: string;
  path: string; // relative to workspace root
  isDir: boolean;
  size?: number;
  modTime?: string;
  children?: FileNode[];
}

export interface MoveResult {
  oldPath: string;
  newPath: string;
  isDir: boolean;
  updatedFiles: string[];
  updatedLinks: number;
}

export interface TabViewState {
  scrollTop: number;
  cursorPos?: number;
  rawScrollTop?: number;
  rawCursorPos?: number;
  isRawMode?: boolean;
}

export interface TabItem {
  id: string; // usually relative path
  path: string;
  name: string;
  content: string;
  originalContent: string;
  isDirty: boolean;
  cursorLine?: number;
  cursorLineNonce?: number;
  cursorCh?: number;
}

export interface SearchMatch {
  lineNumber: number;
  lineContent: string;
}

export interface SearchResult {
  path: string;
  matches: SearchMatch[];
}

export interface GitStatus {
  isRepo: boolean;
  branch: string;
  remoteUrl?: string;
  workspaceEmpty?: boolean;
  clean: boolean;
  modified: string[];
  staged: string[];
  untracked: string[];
  ahead: number;
  behind: number;
}

export interface GitCommitNode {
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
}

export interface GitHistory {
  commits: GitCommitNode[];
  hasMore: boolean;
  branches: string[];
  tags: string[];
}

export interface GitCommitFile {
  status: string;
  path: string;
}

export interface GitCommitDetail {
  hash: string;
  body: string;
  files: GitCommitFile[];
}

export interface ServerInfo {
  workspace: string;
  port: number;
  lanIp?: string;
  token: string;
}

export interface AgentPromptRequest {
  prompt: string;
  filePath?: string;
  selection?: string;
  target: 'claude' | 'antigravity' | 'custom';
}
