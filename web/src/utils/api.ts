import { FileNode, GitStatus, SearchResult, ServerInfo, AgentPromptRequest } from '../types/workspace';
import {
  cacheTree,
  getCachedTree,
  cacheFile,
  getCachedFile,
  getPendingSyncFiles,
  markFileSynced,
} from './offline';

// Read token from localStorage if paired
export function getAuthToken(): string {
  return localStorage.getItem('agy_token') || '';
}

export function setAuthToken(token: string) {
  localStorage.setItem('agy_token', token);
}

function getHeaders(): HeadersInit {
  const token = getAuthToken();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (token) {
    headers['X-Agy-Token'] = token;
  }
  return headers;
}

export async function fetchServerInfo(): Promise<ServerInfo> {
  try {
    const res = await fetch('/api/info', { headers: getHeaders() });
    if (!res.ok) throw new Error('Failed to fetch server info');
    return res.json();
  } catch (err) {
    return {
      workspace: 'Offline Workspace',
      port: 8080,
      token: getAuthToken(),
    };
  }
}

export async function fetchWorkspaceTree(): Promise<FileNode> {
  try {
    const res = await fetch('/api/workspace/tree', { headers: getHeaders() });
    if (!res.ok) throw new Error('Failed to fetch workspace tree');
    const data: FileNode = await res.json();
    await cacheTree(data);
    return data;
  } catch (err) {
    const cached = await getCachedTree();
    if (cached) return cached;
    throw err;
  }
}

export async function readFile(path: string): Promise<string> {
  try {
    const res = await fetch(`/api/workspace/file?path=${encodeURIComponent(path)}`, {
      headers: getHeaders(),
    });
    if (!res.ok) throw new Error(`Failed to read file: ${path}`);
    const data = await res.json();
    await cacheFile(path, data.content, false);
    return data.content;
  } catch (err) {
    const cached = await getCachedFile(path);
    if (cached !== null) return cached;
    throw err;
  }
}

export async function saveFile(path: string, content: string): Promise<void> {
  try {
    const res = await fetch(`/api/workspace/file`, {
      method: 'POST',
      headers: getHeaders(),
      body: JSON.stringify({ path, content }),
    });
    if (!res.ok) throw new Error(`Failed to save file: ${path}`);
    await cacheFile(path, content, false);
  } catch (err) {
    // Save to offline storage and mark as pending sync
    await cacheFile(path, content, true);
  }
}

export async function syncOfflineChanges(): Promise<number> {
  const pending = await getPendingSyncFiles();
  let synced = 0;
  for (const item of pending) {
    try {
      const res = await fetch(`/api/workspace/file`, {
        method: 'POST',
        headers: getHeaders(),
        body: JSON.stringify({ path: item.path, content: item.content }),
      });
      if (res.ok) {
        await markFileSynced(item.path);
        synced++;
      }
    } catch {
      break; // Still offline
    }
  }
  return synced;
}

export async function createFile(path: string, isDir = false): Promise<void> {
  const res = await fetch(`/api/workspace/create`, {
    method: 'POST',
    headers: getHeaders(),
    body: JSON.stringify({ path, isDir }),
  });
  if (!res.ok) throw new Error(`Failed to create: ${path}`);
}

export async function renameFile(oldPath: string, newPath: string): Promise<void> {
  const res = await fetch(`/api/workspace/rename`, {
    method: 'POST',
    headers: getHeaders(),
    body: JSON.stringify({ oldPath, newPath }),
  });
  if (!res.ok) throw new Error(`Failed to rename: ${oldPath}`);
}

export async function deleteFile(path: string): Promise<void> {
  const res = await fetch(`/api/workspace/delete`, {
    method: 'POST',
    headers: getHeaders(),
    body: JSON.stringify({ path }),
  });
  if (!res.ok) throw new Error(`Failed to delete: ${path}`);
}

export async function uploadImage(file: File): Promise<string> {
  const formData = new FormData();
  formData.append('image', file);
  const token = getAuthToken();
  const headers: Record<string, string> = {};
  if (token) headers['X-Agy-Token'] = token;

  const res = await fetch('/api/workspace/upload-image', {
    method: 'POST',
    headers,
    body: formData,
  });
  if (!res.ok) throw new Error('Failed to upload image');
  const data = await res.json();
  return data.path; // e.g. "assets/img-123.png"
}

export async function searchWorkspace(query: string): Promise<SearchResult[]> {
  const res = await fetch(`/api/search?q=${encodeURIComponent(query)}`, {
    headers: getHeaders(),
  });
  if (!res.ok) throw new Error('Search failed');
  return res.json();
}

export async function fetchGitStatus(): Promise<GitStatus> {
  const res = await fetch('/api/git/status', { headers: getHeaders() });
  if (!res.ok) throw new Error('Failed to fetch Git status');
  return res.json();
}

export async function gitCommit(message: string): Promise<void> {
  const res = await fetch('/api/git/commit', {
    method: 'POST',
    headers: getHeaders(),
    body: JSON.stringify({ message }),
  });
  if (!res.ok) throw new Error('Git commit failed');
}

export async function gitPush(): Promise<void> {
  const res = await fetch('/api/git/push', {
    method: 'POST',
    headers: getHeaders(),
  });
  if (!res.ok) throw new Error('Git push failed');
}

export async function gitPull(): Promise<void> {
  const res = await fetch('/api/git/pull', {
    method: 'POST',
    headers: getHeaders(),
  });
  if (!res.ok) throw new Error('Git pull failed');
}

export async function executeAgent(req: AgentPromptRequest): Promise<string> {
  const res = await fetch('/api/agent/exec', {
    method: 'POST',
    headers: getHeaders(),
    body: JSON.stringify(req),
  });
  if (!res.ok) {
    const err = await res.text();
    throw new Error(err || 'Agent execution failed');
  }
  const data = await res.json();
  return data.output;
}

export async function fetchRecentWorkspaces(): Promise<string[]> {
  const res = await fetch('/api/workspace/recent', { headers: getHeaders() });
  if (!res.ok) return [];
  const data = await res.json();
  return data.recent || [];
}

export async function switchWorkspace(path: string): Promise<string> {
  const res = await fetch('/api/workspace/switch', {
    method: 'POST',
    headers: getHeaders(),
    body: JSON.stringify({ path }),
  });
  if (!res.ok) {
    const err = await res.text();
    throw new Error(err || 'Failed to switch workspace');
  }
  const data = await res.json();
  return data.workspace;
}
