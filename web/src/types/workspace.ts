export interface FileNode {
  name: string;
  path: string; // relative to workspace root
  isDir: boolean;
  size?: number;
  modTime?: string;
  children?: FileNode[];
}

export interface TabItem {
  id: string; // usually relative path
  path: string;
  name: string;
  content: string;
  originalContent: string;
  isDirty: boolean;
  cursorLine?: number;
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
  clean: boolean;
  modified: string[];
  staged: string[];
  untracked: string[];
  ahead: number;
  behind: number;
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
