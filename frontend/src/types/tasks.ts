export type TaskPriority = 'highest' | 'high' | 'medium' | 'low' | '';

export interface TaskPersonRef {
  path: string;
  name: string;
}

export interface TaskItem {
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
  priority: TaskPriority;
  tags: string[];
  people: TaskPersonRef[];
  indentLevel: number;
  parentLine: number;
  parentText: string;
  noteModTime: string;
}

export interface TasksIndex {
  tasks: TaskItem[];
  totalCount: number;
  openCount: number;
  doneCount: number;
  overdueCount: number;
  dueTodayCount: number;
  folders: string[];
  tags: string[];
  excludedFolders: string[];
}

export type TaskStatusFilter = 'open' | 'done' | 'all';
export type TaskDueFilter = 'all' | 'overdue' | 'today' | 'week' | 'has_date' | 'no_date';
export type TaskPriorityFilter = 'all' | 'highest' | 'high' | 'medium' | 'low' | 'none';
export type TaskGroupBy = 'note' | 'due' | 'priority' | 'person' | 'folder' | 'none';
export type TaskSortBy = 'modified' | 'due' | 'priority' | 'note' | 'text';
export type TaskSortDir = 'asc' | 'desc';
export type TaskDueDateFormat = 'emoji' | 'plain' | 'at_paren' | 'dataview';
