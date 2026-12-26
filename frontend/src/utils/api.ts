import * as App from '../../wailsjs/go/main/App';
import * as runtime from '../../wailsjs/runtime/runtime';
import {
  FileNode,
  GitCommitDetail,
  GitHistory,
  GitStatus,
  MoveResult,
  SearchResult,
  StartupState,
  WorkspaceInfo,
} from '../types/workspace';
import {
  CalendarNoteResult,
  CalendarSource,
  CalendarSyncResult,
} from '../types/calendar';
import {
  PeopleIndex,
  Person,
  PersonDetail,
  PersonInput,
} from '../types/people';
import { TasksIndex } from '../types/tasks';
import { BookmarksData } from '../types/bookmarks';

export async function fetchWorkspaceInfo(): Promise<WorkspaceInfo> {
  try {
    const info = await App.GetWorkspaceInfo();
    return {
      workspace: info.root || '',
    };
  } catch {
    return {
      workspace: '',
    };
  }
}

export async function fetchStartupState(): Promise<StartupState> {
  try {
    const state = await App.GetStartupState();
    return {
      hasWorkspace: Boolean(state?.hasWorkspace),
      needsSetup: Boolean(state?.needsSetup),
      missingLastWorkspace: state?.missingLastWorkspace || '',
      defaultBrowseDir: state?.defaultBrowseDir || '',
      validRecent: Array.isArray(state?.validRecent) ? state.validRecent : [],
    };
  } catch {
    return {
      hasWorkspace: false,
      needsSetup: false,
      missingLastWorkspace: '',
      defaultBrowseDir: '',
      validRecent: [],
    };
  }
}

export async function fetchWorkspaceTree(): Promise<FileNode | null> {
  const tree = await App.GetTree();
  return (tree as unknown as FileNode) || null;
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

export async function selectWorkspaceDialog(): Promise<string> {
  return App.SelectWorkspaceDialog();
}

export async function selectDirectoryDialog(title?: string, defaultDir?: string): Promise<string> {
  return App.SelectDirectoryDialog(title || '', defaultDir || '');
}

export async function createWorkspaceFolder(
  parentDir: string,
  folderName: string,
  createWelcomeNote: boolean
): Promise<string> {
  return App.CreateWorkspaceFolder(parentDir, folderName, createWelcomeNote);
}

export async function cloneWorkspaceRepo(
  repoUrl: string,
  parentDir: string,
  folderName = ''
): Promise<string> {
  return App.CloneWorkspaceRepo(repoUrl, parentDir, folderName);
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

export async function revealInFileManager(path: string): Promise<void> {
  return App.RevealInFileManager(path);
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

// iCal Calendar backend APIs
export async function fetchCalendarSources(): Promise<CalendarSource[]> {
  try {
    const res = await App.GetCalendarSources();
    return Array.isArray(res) ? (res as unknown as CalendarSource[]) : [];
  } catch {
    return [];
  }
}

export async function saveCalendarSources(sources: CalendarSource[]): Promise<void> {
  return App.SaveCalendarSources(sources as any);
}

export async function selectICSFileDialog(): Promise<string> {
  return App.SelectICSFileDialog();
}

export async function fetchCachedCalendarEvents(
  startISO = '',
  endISO = ''
): Promise<CalendarSyncResult> {
  const res = await App.GetCachedCalendarEvents(startISO, endISO);
  return {
    events: Array.isArray(res?.events) ? (res.events as unknown as CalendarSyncResult['events']) : [],
    statuses: Array.isArray(res?.statuses) ? (res.statuses as unknown as CalendarSyncResult['statuses']) : [],
    syncedAt: res?.syncedAt || '',
  };
}

export async function syncCalendars(
  startISO = '',
  endISO = ''
): Promise<CalendarSyncResult> {
  const res = await App.SyncCalendars(startISO, endISO);
  return {
    events: Array.isArray(res?.events) ? (res.events as unknown as CalendarSyncResult['events']) : [],
    statuses: Array.isArray(res?.statuses) ? (res.statuses as unknown as CalendarSyncResult['statuses']) : [],
    syncedAt: res?.syncedAt || '',
  };
}

export async function testCalendarSource(source: CalendarSource): Promise<number> {
  return App.TestCalendarSource(source as any);
}

export async function ensureCalendarNote(
  relPath: string,
  content: string
): Promise<CalendarNoteResult> {
  const res = await App.EnsureCalendarNote(relPath, content);
  return {
    path: res?.path || relPath,
    created: Boolean(res?.created),
  };
}

// People database & mentions backend APIs
export async function fetchPeopleIndex(peopleFolder: string): Promise<PeopleIndex> {
  const res = await App.GetPeopleIndex(peopleFolder);
  return {
    folder: res?.folder || peopleFolder || 'People',
    people: Array.isArray(res?.people) ? (res.people as unknown as Person[]) : [],
    nodes: Array.isArray(res?.nodes) ? (res.nodes as unknown as PeopleIndex['nodes']) : [],
    edges: Array.isArray(res?.edges) ? (res.edges as unknown as PeopleIndex['edges']) : [],
    totalMentions: res?.totalMentions || 0,
    totalOpenTasks: res?.totalOpenTasks || 0,
  };
}

export async function fetchPersonDetail(
  peopleFolder: string,
  personPath: string
): Promise<PersonDetail> {
  const res = await App.GetPersonDetail(peopleFolder, personPath);
  return {
    person: res.person as unknown as Person,
    mentions: Array.isArray(res?.mentions) ? (res.mentions as unknown as PersonDetail['mentions']) : [],
    tasks: Array.isArray(res?.tasks) ? (res.tasks as unknown as PersonDetail['tasks']) : [],
    coMentions: Array.isArray(res?.coMentions)
      ? (res.coMentions as unknown as PersonDetail['coMentions'])
      : [],
  };
}

export async function createPerson(
  peopleFolder: string,
  input: PersonInput
): Promise<Person> {
  const res = await App.CreatePerson(peopleFolder, input as any);
  return res as unknown as Person;
}

export async function updatePersonMetadata(
  personPath: string,
  input: PersonInput
): Promise<Person> {
  const res = await App.UpdatePersonMetadata(personPath, input as any);
  return res as unknown as Person;
}

export async function togglePersonTask(
  notePath: string,
  lineNumber: number
): Promise<boolean> {
  return App.TogglePersonTask(notePath, lineNumber);
}

export async function fetchTasksIndex(
  peopleFolder: string,
  excludedFolders: string[]
): Promise<TasksIndex> {
  try {
    const res = await App.GetTasksIndex(peopleFolder, excludedFolders);
    return {
      tasks: (res?.tasks || []) as unknown as TasksIndex['tasks'],
      totalCount: res?.totalCount || 0,
      openCount: res?.openCount || 0,
      doneCount: res?.doneCount || 0,
      overdueCount: res?.overdueCount || 0,
      dueTodayCount: res?.dueTodayCount || 0,
      folders: res?.folders || [],
      tags: res?.tags || [],
      excludedFolders: res?.excludedFolders || [],
    };
  } catch (err) {
    console.error('Failed to fetch tasks index:', err);
    return {
      tasks: [],
      totalCount: 0,
      openCount: 0,
      doneCount: 0,
      overdueCount: 0,
      dueTodayCount: 0,
      folders: [],
      tags: [],
      excludedFolders: excludedFolders || [],
    };
  }
}

export async function toggleTask(
  notePath: string,
  lineNumber: number
): Promise<boolean> {
  return App.ToggleTask(notePath, lineNumber);
}

export async function updateTaskDueDate(
  notePath: string,
  lineNumber: number,
  dueDate: string,
  preferredFormat: string
): Promise<string> {
  return App.UpdateTaskDueDate(notePath, lineNumber, dueDate, preferredFormat);
}

export async function fetchBookmarks(): Promise<BookmarksData> {
  const res = await App.GetBookmarks();
  return {
    version: typeof res?.version === 'number' ? res.version : 1,
    pinned: Array.isArray(res?.pinned) ? res.pinned : [],
    groups: Array.isArray(res?.groups)
      ? res.groups.map((g) => ({
          id: g.id,
          name: g.name,
          color: g.color,
          items: Array.isArray(g.items) ? g.items : [],
        }))
      : [],
  };
}

export async function saveBookmarks(data: BookmarksData): Promise<void> {
  return App.SaveBookmarks(data as any);
}
