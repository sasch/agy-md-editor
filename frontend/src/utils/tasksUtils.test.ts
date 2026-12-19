import { describe, expect, it } from 'vitest';
import { TaskItem } from '../types/tasks';
import {
  DEFAULT_TASK_FILTERS,
  classifyDueBucket,
  computeTaskSummary,
  filterTasks,
  formatDueDateLabel,
  getOverdueOpenTasks,
  groupTasks,
  normalizeExcludedFolders,
  normalizeTaskDueDateFormat,
  remapExcludedFoldersForMove,
  resolveWorkspaceExcludedFolders,
  sortCalendarDayTasks,
  sortTasks,
} from './tasksUtils';

function makeTask(overrides: Partial<TaskItem>): TaskItem {
  return {
    id: 'Notes/Plan.md:1',
    notePath: 'Notes/Plan.md',
    noteTitle: 'Plan',
    folder: 'Notes',
    lineNumber: 1,
    rawLine: '- [ ] Task',
    text: 'Task',
    section: '',
    done: false,
    dueDate: '',
    priority: '',
    tags: [],
    people: [],
    indentLevel: 0,
    parentLine: 0,
    parentText: '',
    noteModTime: '2026-12-18T10:00:00Z',
    ...overrides,
  };
}

describe('tasksUtils', () => {
  it('normalizes and resolves excluded folders per workspace', () => {
    expect(normalizeExcludedFolders([' /Templates/ ', 'Archive\\2025', 'templates', '..'])).toEqual([
      'Templates',
      'Archive/2025',
    ]);

    const globalOnly = resolveWorkspaceExcludedFolders(['Templates'], {}, '/ws/notes');
    expect(globalOnly).toEqual({ folders: ['Templates'], isOverridden: false });

    const overridden = resolveWorkspaceExcludedFolders(
      ['Templates'],
      { '/ws/notes': ['Archive', 'Drafts'] },
      '/ws/notes/'
    );
    expect(overridden).toEqual({ folders: ['Archive', 'Drafts'], isOverridden: true });

    const remapped = remapExcludedFoldersForMove(['Archive', 'Archive/Old', 'Templates'], 'Archive', 'Vault/Archive', true);
    expect(remapped).toEqual(['Vault/Archive', 'Vault/Archive/Old', 'Templates']);
  });

  it('classifies and formats due dates relative to today', () => {
    const today = '2026-12-18';
    expect(classifyDueBucket('2026-12-15', today)).toBe('overdue');
    expect(classifyDueBucket('2026-12-18', today)).toBe('today');
    expect(classifyDueBucket('2026-12-19', today)).toBe('tomorrow');
    expect(classifyDueBucket('2026-12-23', today)).toBe('week');
    expect(classifyDueBucket('2027-01-10', today)).toBe('later');
    expect(classifyDueBucket('', today)).toBe('no_date');

    expect(formatDueDateLabel('2026-12-18', today)).toBe('Today');
    expect(formatDueDateLabel('2026-12-19', today)).toBe('Tomorrow');
    expect(formatDueDateLabel('2026-12-17', today)).toBe('Yesterday');
    expect(formatDueDateLabel('2026-12-15', today)).toBe('3d overdue');
  });

  it('computes summary counts and filters by status, due, priority, person, tag, folder, current note, and search', () => {
    const today = '2026-12-18';
    const tasks: TaskItem[] = [
      makeTask({
        id: 'A.md:1',
        notePath: 'A.md',
        noteTitle: 'A',
        folder: '',
        text: 'Send proposal to @Alice',
        dueDate: '2026-12-10',
        priority: 'high',
        tags: ['sales'],
        people: [{ path: 'People/Alice.md', name: 'Alice' }],
      }),
      makeTask({
        id: 'Projects/B.md:3',
        notePath: 'Projects/B.md',
        noteTitle: 'B',
        folder: 'Projects',
        text: 'Fix login bug',
        dueDate: '2026-12-18',
        priority: 'highest',
        tags: ['backend'],
      }),
      makeTask({
        id: 'Projects/B.md:4',
        notePath: 'Projects/B.md',
        noteTitle: 'B',
        folder: 'Projects',
        text: 'Completed item',
        done: true,
        dueDate: '2026-12-01',
      }),
    ];

    expect(computeTaskSummary(tasks, today)).toEqual({
      total: 3,
      open: 2,
      done: 1,
      overdue: 1,
      today: 1,
    });

    expect(filterTasks(tasks, { ...DEFAULT_TASK_FILTERS, status: 'open' }, today)).toHaveLength(2);
    expect(filterTasks(tasks, { ...DEFAULT_TASK_FILTERS, status: 'done' }, today)).toHaveLength(1);
    expect(filterTasks(tasks, { ...DEFAULT_TASK_FILTERS, due: 'overdue' }, today).map((t) => t.id)).toEqual(['A.md:1']);
    expect(filterTasks(tasks, { ...DEFAULT_TASK_FILTERS, priority: 'highest' }, today).map((t) => t.id)).toEqual(['Projects/B.md:3']);
    expect(filterTasks(tasks, { ...DEFAULT_TASK_FILTERS, personPath: 'People/Alice.md' }, today).map((t) => t.id)).toEqual(['A.md:1']);
    expect(filterTasks(tasks, { ...DEFAULT_TASK_FILTERS, tag: 'backend' }, today).map((t) => t.id)).toEqual(['Projects/B.md:3']);
    expect(filterTasks(tasks, { ...DEFAULT_TASK_FILTERS, folder: '__root__' }, today).map((t) => t.id)).toEqual(['A.md:1']);
    expect(filterTasks(tasks, { ...DEFAULT_TASK_FILTERS, currentNoteOnly: true }, today, 'Projects/B.md').map((t) => t.id)).toEqual(['Projects/B.md:3']);
    expect(filterTasks(tasks, { ...DEFAULT_TASK_FILTERS, query: '#sales' }, today).map((t) => t.id)).toEqual(['A.md:1']);
  });

  it('sorts and groups tasks cleanly', () => {
    const today = '2026-12-18';
    const tasks: TaskItem[] = [
      makeTask({ id: 'n1:1', notePath: 'n1.md', noteTitle: 'N1', lineNumber: 1, text: 'Later task', dueDate: '2027-01-05', priority: 'low', noteModTime: '2026-12-17T10:00:00Z' }),
      makeTask({ id: 'n2:2', notePath: 'n2.md', noteTitle: 'N2', lineNumber: 2, text: 'No date task', dueDate: '', priority: '', noteModTime: '2026-12-18T10:00:00Z' }),
      makeTask({ id: 'n1:3', notePath: 'n1.md', noteTitle: 'N1', lineNumber: 3, text: 'Urgent overdue', dueDate: '2026-12-10', priority: 'highest', noteModTime: '2026-12-17T10:00:00Z' }),
    ];

    // Due date asc keeps undated tasks last
    expect(sortTasks(tasks, 'due', 'asc').map((t) => t.id)).toEqual(['n1:3', 'n1:1', 'n2:2']);
    // Priority desc keeps no-priority tasks last
    expect(sortTasks(tasks, 'priority', 'desc').map((t) => t.id)).toEqual(['n1:3', 'n1:1', 'n2:2']);
    // Grouped by note preserves line order within note
    const byNote = groupTasks(tasks, 'note', 'modified', 'desc', today);
    expect(byNote.map((g) => g.label)).toEqual(['N2', 'N1']);
    expect(byNote[1].items.map((t) => t.lineNumber)).toEqual([1, 3]);
    // Grouped by due date orders Overdue -> Later -> No Due Date
    const byDue = groupTasks(tasks, 'due', 'due', 'asc', today);
    expect(byDue.map((g) => g.label)).toEqual(['Overdue', 'Later', 'No Due Date']);
  });

  it('sorts calendar day tasks with open priority first and completed last, and extracts overdue open tasks', () => {
    const today = '2026-12-19';
    const dayTasks: TaskItem[] = [
      makeTask({ id: 'done-high', done: true, priority: 'highest', dueDate: today }),
      makeTask({ id: 'open-low', done: false, priority: 'low', dueDate: today }),
      makeTask({ id: 'open-high', done: false, priority: 'high', dueDate: today }),
      makeTask({ id: 'open-none', done: false, priority: '', dueDate: today }),
    ];

    expect(sortCalendarDayTasks(dayTasks).map((t) => t.id)).toEqual([
      'open-high',
      'open-low',
      'open-none',
      'done-high',
    ]);

    const mixed: TaskItem[] = [
      makeTask({ id: 'overdue-done', done: true, dueDate: '2026-12-10' }),
      makeTask({ id: 'overdue-newer', done: false, dueDate: '2026-12-18', priority: 'low' }),
      makeTask({ id: 'overdue-older-low', done: false, dueDate: '2026-12-12', priority: 'low' }),
      makeTask({ id: 'overdue-older-high', done: false, dueDate: '2026-12-12', priority: 'highest' }),
      makeTask({ id: 'due-today', done: false, dueDate: today }),
      makeTask({ id: 'no-date', done: false, dueDate: '' }),
    ];

    expect(getOverdueOpenTasks(mixed, today).map((t) => t.id)).toEqual([
      'overdue-older-high',
      'overdue-older-low',
      'overdue-newer',
    ]);

    expect(normalizeTaskDueDateFormat('plain')).toBe('plain');
    expect(normalizeTaskDueDateFormat('at_paren')).toBe('at_paren');
    expect(normalizeTaskDueDateFormat('dataview')).toBe('dataview');
    expect(normalizeTaskDueDateFormat('unknown')).toBe('emoji');
  });
});
