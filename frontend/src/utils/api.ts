import * as App from '../../wailsjs/go/main/App';
import * as runtime from '../../wailsjs/runtime/runtime';
import {
  FileNode,
  GitCommitDetail,
  GitHistory,
  GitStatus,
  MoveResult,
  SearchResult,
  ServerInfo,
} from '../types/workspace';

export async function fetchServerInfo(): Promise<ServerInfo> {
  try {
    const info = await App.GetWorkspaceInfo();
    return {
      workspace: info.root || 'Workspace',
      port: 0,
      token: '',
    };
  } catch (err) {
    return {
      workspace: 'Workspace',
      port: 0,
      token: '',
    };
  }
}

export async function fetchWorkspaceTree(): Promise<FileNode> {
  const tree = await App.GetTree();
  return tree as unknown as FileNode;
}

export async function readFile(path: string): Promise<string> {
  return App.ReadFile(path);
}

export async function saveFile(path: string, content: string): Promise<void> {
  return App.SaveFile(path, content);
}

export async function createFile(path: string, isDir: boolean): Promise<void> {
  return App.CreateItem(path, isDir);
}

export async function renameFile(oldPath: string, newPath: string): Promise<MoveResult> {
  const res = await App.RenameItem(oldPath, newPath);
  return res as unknown as MoveResult;
}

export const moveItem = renameFile;

export async function deleteFile(path: string): Promise<void> {
  return App.DeleteItem(path);
}

export async function openFileDialog(title?: string): Promise<string> {
  return App.OpenFileDialog(title || '');
}

export async function saveFileDialog(title?: string, defaultFilename?: string): Promise<string> {
  return App.SaveFileDialog(title || '', defaultFilename || '');
}

export async function saveFileAs(path: string, content: string): Promise<void> {
  return App.SaveFileAs(path, content);
}

export async function saveBase64FileAs(path: string, base64Data: string): Promise<void> {
  return App.SaveBase64FileAs(path, base64Data);
}

export async function copyPNGToClipboard(base64Data: string): Promise<void> {
  return App.CopyPNGToClipboard(base64Data);
}

export async function setWindowTitle(title: string): Promise<void> {
  return App.SetWindowTitle(title);
}

export async function openURL(url: string): Promise<void> {
  return App.OpenURL(url);
}

export async function quitApp(): Promise<void> {
  return App.QuitApp();
}

export function onMenuAction(action: string, callback: () => void): () => void {
  const unsub = runtime.EventsOn(`menu:${action}`, callback);
  return () => {
    if (typeof unsub === 'function') unsub();
  };
}

export async function selectWorkspaceDialog(): Promise<string> {
  return App.SelectWorkspaceDialog();
}

export async function switchWorkspace(path: string): Promise<string> {
  await App.SwitchWorkspace(path);
  const info = await App.GetWorkspaceInfo();
  return info.root || path;
}

export async function fetchRecentWorkspaces(): Promise<string[]> {
  const res = await App.GetRecentWorkspaces();
  return Array.isArray(res) ? res : [];
}

export async function searchFiles(query: string): Promise<SearchResult[]> {
  const res = await App.Search(query);
  return Array.isArray(res) ? (res as unknown as SearchResult[]) : [];
}

export const searchWorkspace = searchFiles;

export async function uploadImage(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const base64Data = (reader.result as string).split(',')[1] || '';
        const path = await App.UploadImage(file.name, base64Data);
        resolve(path);
      } catch (err) {
        reject(err);
      }
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

export async function executeAgent(req: {
  prompt: string;
  filePath?: string;
  selection?: string;
  target?: string;
}): Promise<string> {
  return App.ExecuteAgent(req.prompt, req.filePath || '', req.selection || '', req.target || 'claude');
}

export async function fetchGitStatus(): Promise<GitStatus> {
  const status = await App.GetGitStatus();
  return status as unknown as GitStatus;
}

export async function gitCommit(message: string): Promise<void> {
  return App.GitCommit(message);
}

export async function gitPush(): Promise<void> {
  return App.GitPush();
}

export async function gitPull(): Promise<void> {
  return App.GitPull();
}

export async function gitClone(repoUrl: string, intoSubfolder = false): Promise<string> {
  return App.GitClone(repoUrl, intoSubfolder);
}

export async function gitSetRemote(remoteUrl: string): Promise<void> {
  return App.GitSetRemote(remoteUrl);
}

export async function fetchGitHistory(limit = 50): Promise<GitHistory> {
  const history = await App.GetGitHistory(limit);
  return history as unknown as GitHistory;
}

export async function fetchGitCommitDetail(hash: string): Promise<GitCommitDetail> {
  const detail = await App.GetGitCommitDetail(hash);
  return detail as unknown as GitCommitDetail;
}

export async function openWithDefaultApp(path: string): Promise<void> {
  return App.OpenWithDefaultApp(path);
}

// Real-time filesystem events emitted from Go watcher
export function onFileChanged(callback: (path: string) => void): () => void {
  const unsub = runtime.EventsOn('file_changed', (path: string) => callback(path));
  return () => {
    if (typeof unsub === 'function') unsub();
  };
}

export function onTreeChanged(callback: () => void): () => void {
  const unsub = runtime.EventsOn('tree_changed', () => callback());
  return () => {
    if (typeof unsub === 'function') unsub();
  };
}

export interface UpdateInfo {
  currentVersion: string;
  latestVersion: string;
  updateAvailable: boolean;
  releaseNotes: string;
  releaseUrl: string;
  downloadUrl: string;
  assetName: string;
  assetSize: number;
}

export interface UpdateProgress {
  percent: number;
  downloaded: number;
  total: number;
}

export async function checkForUpdate(): Promise<UpdateInfo> {
  const info = await App.CheckForUpdate();
  return info as unknown as UpdateInfo;
}

export async function installUpdate(downloadUrl: string): Promise<void> {
  return App.InstallUpdate(downloadUrl);
}

export function onUpdateProgress(callback: (progress: UpdateProgress) => void): () => void {
  const unsub = runtime.EventsOn('update_progress', (progress: UpdateProgress) => callback(progress));
  return () => {
    if (typeof unsub === 'function') unsub();
  };
}
