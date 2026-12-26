import React, { useState, useEffect, useMemo } from 'react';
import {
  X,
  Settings,
  Sliders,
  Type,
  GitBranch,
  Folder,
  FolderOpen,
  Check,
  CheckCircle2,
  ChevronDown,
  CalendarDays,
  Plus,
  Trash2,
  Pencil,
  Link,
  FileText,
  RotateCcw,
  Loader2,
  AlertCircle,
  Users,
  Search,
  CheckSquare,
  Minus,
} from 'lucide-react';
import {
  selectWorkspaceDialog,
  selectDirectoryDialog,
  selectICSFileDialog,
  testCalendarSource,
} from '../../utils/api';
import { FileNode } from '../../types/workspace';
import { SpellcheckMode } from '../../utils/spellchecker';
import {
  CalendarSource,
  CalendarTimeFormat,
  CalendarWeekStart,
} from '../../types/calendar';
import { PersonClickBehavior } from '../../types/people';
import {
  DEFAULT_PEOPLE_FOLDER,
  collectWorkspaceFolders,
  inspectPeopleFolderInTree,
  normalizePeopleFolder,
  normalizeWorkspaceKey,
  relativizeFolderToWorkspace,
  resolveWorkspacePeopleFolder,
} from '../../utils/peopleUtils';
import {
  CALENDAR_NOTE_DATE_PRESETS,
  CALENDAR_TEMPLATE_PLACEHOLDERS,
  DEFAULT_CALENDAR_FILENAME_PATTERN,
  DEFAULT_CALENDAR_NOTE_DATE_FORMAT,
  DEFAULT_CALENDAR_NOTE_TEMPLATE,
  doesPathExistInTree,
  formatSampleDatePattern,
} from '../../utils/calendarTemplates';
import {
  DEFAULT_TASK_DUE_DATE_FORMAT,
  TASK_DUE_DATE_FORMAT_OPTIONS,
  normalizeExcludedFolders,
  normalizeTaskDueDateFormat,
  resolveWorkspaceExcludedFolders,
} from '../../utils/tasksUtils';
import { TaskDueDateFormat } from '../../types/tasks';
import {
  DEFAULT_NEW_NOTE_FILENAME_PATTERN,
  DEFAULT_NEW_NOTE_TEMPLATE,
  NEW_NOTE_FILENAME_PLACEHOLDERS,
  NEW_NOTE_FOLDER_PLACEHOLDERS,
  NEW_NOTE_FOLDER_PRESETS,
  NEW_NOTE_TEMPLATE_PLACEHOLDERS,
  NewNoteDateFormatMode,
  PREVIOUS_DEFAULT_NEW_NOTE_TEMPLATE,
  WorkspaceNewNoteFolderConfig,
  buildNoteFilenameFromPattern,
  buildPredefinedNoteTarget,
  resolveNewNoteDateFormat,
  resolveWorkspaceNewNoteFolderConfig,
  validateNewNoteFolderPattern,
} from '../../utils/noteTemplates';
import {
  MIN_EDITOR_FONT_SIZE,
  MAX_EDITOR_FONT_SIZE,
  DEFAULT_EDITOR_FONT_SIZE,
  clampEditorFontSize,
  stepEditorFontSize,
} from '../../utils/fontSize';

export type SettingsTab = 'general' | 'editor' | 'notes' | 'git' | 'calendar' | 'people' | 'tasks';

export interface EditorSettings {
  autoSave: boolean;
  autoSaveMode: 'blur' | 'debounce';
  fontSize: number;
  fontSizeWheelZoom: boolean;
  fontSizeKeyboardZoom: boolean;
  lineNumbers: boolean;
  wordWrap: boolean;
  defaultWorkspace: string;
  gitAutoRefresh: boolean;
  spellcheckMode: SpellcheckMode;
  smartTypography: boolean;
  checkUpdatesOnStartup: boolean;
  newNoteUseDatedFilename: boolean;
  newNoteDateFormatMode: NewNoteDateFormatMode;
  newNoteDateFormat: string;
  newNoteFilenamePattern: string;
  newNoteUseTemplate: boolean;
  newNoteTemplate: string;
  newNoteFoldersByWorkspace: Record<string, WorkspaceNewNoteFolderConfig>;
  calendarSyncIntervalMin: number;
  calendarWeekStartsOn: CalendarWeekStart;
  calendarTimeFormat: CalendarTimeFormat;
  calendarShowDeclined: boolean;
  calendarShowDatedNotes: boolean;
  calendarShowTasks: boolean;
  calendarNoteDateFormat: string;
  calendarNoteFolder: string;
  calendarFilenamePattern: string;
  calendarNoteTemplate: string;
  peopleFolder: string;
  peopleFoldersByWorkspace: Record<string, string>;
  personClickBehavior: PersonClickBehavior;
  tasksExcludedFolders: string[];
  tasksExcludedFoldersByWorkspace: Record<string, string[]>;
  tasksDueDateFormat: TaskDueDateFormat;
}

const DEFAULT_SETTINGS: EditorSettings = {
  autoSave: true,
  autoSaveMode: 'blur',
  fontSize: DEFAULT_EDITOR_FONT_SIZE,
  fontSizeWheelZoom: true,
  fontSizeKeyboardZoom: true,
  lineNumbers: true,
  wordWrap: true,
  defaultWorkspace: '',
  gitAutoRefresh: true,
  spellcheckMode: 'both',
  smartTypography: true,
  checkUpdatesOnStartup: true,
  newNoteUseDatedFilename: true,
  newNoteDateFormatMode: 'calendar',
  newNoteDateFormat: DEFAULT_CALENDAR_NOTE_DATE_FORMAT,
  newNoteFilenamePattern: DEFAULT_NEW_NOTE_FILENAME_PATTERN,
  newNoteUseTemplate: true,
  newNoteTemplate: DEFAULT_NEW_NOTE_TEMPLATE,
  newNoteFoldersByWorkspace: {},
  calendarSyncIntervalMin: 15,
  calendarWeekStartsOn: 'monday',
  calendarTimeFormat: '24h',
  calendarShowDeclined: false,
  calendarShowDatedNotes: true,
  calendarShowTasks: true,
  calendarNoteDateFormat: DEFAULT_CALENDAR_NOTE_DATE_FORMAT,
  calendarNoteFolder: '',
  calendarFilenamePattern: DEFAULT_CALENDAR_FILENAME_PATTERN,
  calendarNoteTemplate: DEFAULT_CALENDAR_NOTE_TEMPLATE,
  peopleFolder: DEFAULT_PEOPLE_FOLDER,
  peopleFoldersByWorkspace: {},
  personClickBehavior: 'sidebar',
  tasksExcludedFolders: [],
  tasksExcludedFoldersByWorkspace: {},
  tasksDueDateFormat: DEFAULT_TASK_DUE_DATE_FORMAT,
};

const CALENDAR_COLOR_SWATCHES = [
  '#3b82f6', // blue
  '#10b981', // emerald
  '#f59e0b', // amber
  '#a855f7', // purple
  '#f43f5e', // rose
  '#06b6d4', // cyan
];

function maskCalendarLocation(kind: 'url' | 'file', location: string): string {
  if (kind === 'file') return `File: ${location}`;
  return location
    .replace(/(\/private-)[^/]+/gi, '$1••••••••')
    .replace(/([?&](?:token|key|secret|auth|pwd|password)=)[^&]+/gi, '$1••••••••');
}

export function loadSettings(): EditorSettings {
  try {
    const raw = localStorage.getItem('agy_editor_settings');
    if (raw) {
      const parsed = JSON.parse(raw);
      const migratedTemplate =
        parsed?.newNoteTemplate === PREVIOUS_DEFAULT_NEW_NOTE_TEMPLATE
          ? DEFAULT_NEW_NOTE_TEMPLATE
          : parsed?.newNoteTemplate;
      return {
        ...DEFAULT_SETTINGS,
        ...parsed,
        fontSize: clampEditorFontSize(parsed?.fontSize),
        fontSizeWheelZoom:
          typeof parsed?.fontSizeWheelZoom === 'boolean' ? parsed.fontSizeWheelZoom : true,
        fontSizeKeyboardZoom:
          typeof parsed?.fontSizeKeyboardZoom === 'boolean' ? parsed.fontSizeKeyboardZoom : true,
        ...(migratedTemplate !== undefined ? { newNoteTemplate: migratedTemplate } : {}),
        newNoteFoldersByWorkspace:
          parsed &&
          typeof parsed.newNoteFoldersByWorkspace === 'object' &&
          parsed.newNoteFoldersByWorkspace !== null
            ? parsed.newNoteFoldersByWorkspace
            : {},
        peopleFoldersByWorkspace:
          parsed && typeof parsed.peopleFoldersByWorkspace === 'object' && parsed.peopleFoldersByWorkspace !== null
            ? parsed.peopleFoldersByWorkspace
            : {},
        tasksExcludedFolders: Array.isArray(parsed?.tasksExcludedFolders)
          ? normalizeExcludedFolders(parsed.tasksExcludedFolders)
          : [],
        tasksExcludedFoldersByWorkspace:
          parsed &&
          typeof parsed.tasksExcludedFoldersByWorkspace === 'object' &&
          parsed.tasksExcludedFoldersByWorkspace !== null
            ? parsed.tasksExcludedFoldersByWorkspace
            : {},
        tasksDueDateFormat: normalizeTaskDueDateFormat(parsed?.tasksDueDateFormat),
      };
    }
    const legacyAutoSave = localStorage.getItem('agy_autosave');
    if (legacyAutoSave !== null) {
      return { ...DEFAULT_SETTINGS, autoSave: legacyAutoSave === 'true' };
    }
  } catch (err) {
    console.error('Failed to load settings', err);
  }
  return DEFAULT_SETTINGS;
}

export function saveSettings(settings: EditorSettings) {
  try {
    localStorage.setItem('agy_editor_settings', JSON.stringify(settings));
    localStorage.setItem('agy_autosave', String(settings.autoSave));
  } catch (err) {
    console.error('Failed to save settings', err);
  }
}

interface SettingsModalProps {
  isOpen: boolean;
  initialTab?: SettingsTab;
  workspacePath?: string;
  workspaceTree?: FileNode | null;
  calendarSources?: CalendarSource[];
  onSaveCalendarSources?: (sources: CalendarSource[]) => Promise<void> | void;
  onClose: () => void;
  onSettingsChanged: (settings: EditorSettings) => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  isOpen,
  initialTab = 'general',
  workspacePath = '',
  workspaceTree = null,
  calendarSources = [],
  onSaveCalendarSources,
  onClose,
  onSettingsChanged,
}) => {
  const [activeTab, setActiveTab] = useState<SettingsTab>(initialTab);
  const [settings, setSettings] = useState<EditorSettings>(loadSettings);
  const [savedNotice, setSavedNotice] = useState(false);

  // People folder picker state
  const [isPeoplePickerOpen, setIsPeoplePickerOpen] = useState(false);
  const [peopleFolderFilter, setPeopleFolderFilter] = useState('');
  const [peopleBrowseError, setPeopleBrowseError] = useState<string | null>(null);

  // Tasks excluded folders picker state
  const [workspaceExcludeInput, setWorkspaceExcludeInput] = useState('');
  const [defaultExcludeInput, setDefaultExcludeInput] = useState('');
  const [isTasksPickerOpen, setIsTasksPickerOpen] = useState(false);
  const [tasksFolderFilter, setTasksFolderFilter] = useState('');

  // Predefined new-note folder picker state
  const [isNewNoteFolderPickerOpen, setIsNewNoteFolderPickerOpen] = useState(false);
  const [newNoteFolderFilter, setNewNoteFolderFilter] = useState('');
  const [newNoteFolderBrowseError, setNewNoteFolderBrowseError] = useState<string | null>(null);

  // Calendar source editor form state
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [formName, setFormName] = useState('');
  const [formKind, setFormKind] = useState<'url' | 'file'>('url');
  const [formLocation, setFormLocation] = useState('');
  const [formEmail, setFormEmail] = useState('');
  const [formColor, setFormColor] = useState(CALENDAR_COLOR_SWATCHES[0]);
  const [isTestingFeed, setIsTestingFeed] = useState(false);
  const [testResult, setTestResult] = useState<{ ok: boolean; message: string } | null>(null);
  const [isCustomDateFormat, setIsCustomDateFormat] = useState<boolean>(() => {
    const initial = loadSettings().calendarNoteDateFormat || DEFAULT_CALENDAR_NOTE_DATE_FORMAT;
    return !CALENDAR_NOTE_DATE_PRESETS.some((p) => p.id === initial);
  });
  const [isCustomNewNoteDateFormat, setIsCustomNewNoteDateFormat] = useState<boolean>(() => {
    const initial = loadSettings();
    return (
      initial.newNoteDateFormatMode === 'custom' &&
      !CALENDAR_NOTE_DATE_PRESETS.some(
        (p) => p.id === (initial.newNoteDateFormat || DEFAULT_CALENDAR_NOTE_DATE_FORMAT)
      )
    );
  });

  useEffect(() => {
    if (isOpen) {
      setActiveTab(initialTab);
      const loaded = loadSettings();
      setSettings(loaded);
      setIsCustomDateFormat(
        !CALENDAR_NOTE_DATE_PRESETS.some(
          (p) => p.id === (loaded.calendarNoteDateFormat || DEFAULT_CALENDAR_NOTE_DATE_FORMAT)
        )
      );
      setIsCustomNewNoteDateFormat(
        loaded.newNoteDateFormatMode === 'custom' &&
          !CALENDAR_NOTE_DATE_PRESETS.some(
            (p) => p.id === (loaded.newNoteDateFormat || DEFAULT_CALENDAR_NOTE_DATE_FORMAT)
          )
      );
      setSavedNotice(false);
      setIsFormOpen(false);
      setTestResult(null);
      setIsPeoplePickerOpen(false);
      setPeopleFolderFilter('');
      setPeopleBrowseError(null);
      setWorkspaceExcludeInput('');
      setDefaultExcludeInput('');
      setIsTasksPickerOpen(false);
      setTasksFolderFilter('');
      setIsNewNoteFolderPickerOpen(false);
      setNewNoteFolderFilter('');
      setNewNoteFolderBrowseError(null);
    }
  }, [isOpen, initialTab]);

  const workspaceFolders = useMemo(
    () => collectWorkspaceFolders(workspaceTree),
    [workspaceTree]
  );

  const filteredWorkspaceFolders = useMemo(() => {
    const q = peopleFolderFilter.trim().toLowerCase();
    if (!q) return workspaceFolders;
    return workspaceFolders.filter((f) => f.path.toLowerCase().includes(q));
  }, [workspaceFolders, peopleFolderFilter]);

  const workspaceKey = useMemo(() => normalizeWorkspaceKey(workspacePath), [workspacePath]);
  const workspaceDisplayName = useMemo(() => {
    if (!workspacePath) return '';
    return workspacePath.split(/[/\\]/).filter(Boolean).pop() || workspacePath;
  }, [workspacePath]);

  const resolvedWorkspacePeople = useMemo(
    () =>
      resolveWorkspacePeopleFolder(
        settings.peopleFolder,
        settings.peopleFoldersByWorkspace,
        workspacePath
      ),
    [settings.peopleFolder, settings.peopleFoldersByWorkspace, workspacePath]
  );

  const workspacePeopleInspection = useMemo(
    () => inspectPeopleFolderInTree(workspaceTree, resolvedWorkspacePeople.folder),
    [workspaceTree, resolvedWorkspacePeople.folder]
  );

  const resolvedWorkspaceExcluded = useMemo(
    () =>
      resolveWorkspaceExcludedFolders(
        settings.tasksExcludedFolders,
        settings.tasksExcludedFoldersByWorkspace,
        workspacePath
      ),
    [settings.tasksExcludedFolders, settings.tasksExcludedFoldersByWorkspace, workspacePath]
  );

  const filteredTasksWorkspaceFolders = useMemo(() => {
    const q = tasksFolderFilter.trim().toLowerCase();
    if (!q) return workspaceFolders;
    return workspaceFolders.filter((f) => f.path.toLowerCase().includes(q));
  }, [workspaceFolders, tasksFolderFilter]);

  const resolvedWorkspaceNewNoteFolder = useMemo(
    () =>
      resolveWorkspaceNewNoteFolderConfig(
        settings.newNoteFoldersByWorkspace,
        workspacePath
      ),
    [settings.newNoteFoldersByWorkspace, workspacePath]
  );

  const filteredNewNoteWorkspaceFolders = useMemo(() => {
    const q = newNoteFolderFilter.trim().toLowerCase();
    if (!q) return workspaceFolders;
    return workspaceFolders.filter((f) => f.path.toLowerCase().includes(q));
  }, [workspaceFolders, newNoteFolderFilter]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleChange = <K extends keyof EditorSettings>(key: K, value: EditorSettings[K]) => {
    const updated = { ...settings, [key]: value };
    setSettings(updated);
    saveSettings(updated);
    onSettingsChanged(updated);
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 1500);
  };

  const handleSetWorkspacePeopleFolder = (nextValue: string) => {
    if (!workspaceKey) return;
    setPeopleBrowseError(null);
    const nextMap = { ...(settings.peopleFoldersByWorkspace || {}) };
    if (nextValue.trim() === '') {
      delete nextMap[workspaceKey];
    } else {
      nextMap[workspaceKey] = nextValue;
    }
    handleChange('peopleFoldersByWorkspace', nextMap);
  };

  const handleResetWorkspacePeopleFolder = () => {
    if (!workspaceKey) return;
    setPeopleBrowseError(null);
    const nextMap = { ...(settings.peopleFoldersByWorkspace || {}) };
    delete nextMap[workspaceKey];
    handleChange('peopleFoldersByWorkspace', nextMap);
  };

  const handleUpdateWorkspaceNewNoteFolder = (patch: Partial<WorkspaceNewNoteFolderConfig>) => {
    if (!workspaceKey) return;
    setNewNoteFolderBrowseError(null);
    const current = resolveWorkspaceNewNoteFolderConfig(
      settings.newNoteFoldersByWorkspace,
      workspacePath
    );
    const nextConfig: WorkspaceNewNoteFolderConfig = {
      ...current,
      ...patch,
    };
    const nextMap = {
      ...(settings.newNoteFoldersByWorkspace || {}),
      [workspaceKey]: nextConfig,
    };
    handleChange('newNoteFoldersByWorkspace', nextMap);
  };

  const handleAppendNewNoteFolderToken = (token: string) => {
    const current = resolvedWorkspaceNewNoteFolder.folderPattern;
    const sep = current.length > 0 && !current.endsWith('/') && !current.endsWith('-') ? '/' : '';
    handleUpdateWorkspaceNewNoteFolder({ folderPattern: `${current}${sep}${token}` });
  };

  const handleBrowseWorkspaceNewNoteFolder = async () => {
    if (!workspacePath) return;
    setNewNoteFolderBrowseError(null);
    try {
      const picked = await selectDirectoryDialog(
        'Select Default New Note Folder inside Workspace',
        workspacePath
      );
      if (!picked) return;
      const result = relativizeFolderToWorkspace(workspacePath, picked);
      if (!result.ok) {
        setNewNoteFolderBrowseError(result.error);
        return;
      }
      handleUpdateWorkspaceNewNoteFolder({ folderPattern: result.relPath });
      setIsNewNoteFolderPickerOpen(false);
    } catch (err) {
      console.error('Failed to browse new-note folder', err);
      setNewNoteFolderBrowseError('Could not open folder picker dialog.');
    }
  };

  const handleSetWorkspaceExcludedFolders = (nextList: string[]) => {
    if (!workspaceKey) return;
    const normalized = normalizeExcludedFolders(nextList);
    const nextMap = { ...(settings.tasksExcludedFoldersByWorkspace || {}) };
    nextMap[workspaceKey] = normalized;
    handleChange('tasksExcludedFoldersByWorkspace', nextMap);
  };

  const handleAddWorkspaceExcludedFolder = (rawPath: string) => {
    const cleaned = normalizeExcludedFolders([rawPath]);
    if (cleaned.length === 0) return;
    const base = resolvedWorkspaceExcluded.folders;
    handleSetWorkspaceExcludedFolders([...base, ...cleaned]);
    setWorkspaceExcludeInput('');
  };

  const handleRemoveWorkspaceExcludedFolder = (target: string) => {
    const lower = target.toLowerCase();
    const next = resolvedWorkspaceExcluded.folders.filter((f) => f.toLowerCase() !== lower);
    handleSetWorkspaceExcludedFolders(next);
  };

  const handleResetWorkspaceExcludedFolders = () => {
    if (!workspaceKey) return;
    const nextMap = { ...(settings.tasksExcludedFoldersByWorkspace || {}) };
    delete nextMap[workspaceKey];
    handleChange('tasksExcludedFoldersByWorkspace', nextMap);
  };

  const handleAddDefaultExcludedFolder = (rawPath: string) => {
    const cleaned = normalizeExcludedFolders([rawPath]);
    if (cleaned.length === 0) return;
    handleChange('tasksExcludedFolders', normalizeExcludedFolders([...(settings.tasksExcludedFolders || []), ...cleaned]));
    setDefaultExcludeInput('');
  };

  const handleRemoveDefaultExcludedFolder = (target: string) => {
    const lower = target.toLowerCase();
    handleChange(
      'tasksExcludedFolders',
      (settings.tasksExcludedFolders || []).filter((f) => f.toLowerCase() !== lower)
    );
  };

  const handleBrowseWorkspacePeopleFolder = async () => {
    if (!workspacePath) return;
    setPeopleBrowseError(null);
    try {
      const picked = await selectDirectoryDialog(
        'Select People Folder inside Workspace',
        workspacePath
      );
      if (!picked) return;
      const result = relativizeFolderToWorkspace(workspacePath, picked);
      if (!result.ok) {
        setPeopleBrowseError(result.error);
        return;
      }
      handleSetWorkspacePeopleFolder(result.relPath);
      setIsPeoplePickerOpen(false);
    } catch (err) {
      console.error('Failed to browse People folder', err);
      setPeopleBrowseError('Could not open folder picker dialog.');
    }
  };

  const handleBrowseDefaultWorkspace = async () => {
    try {
      const selected = await selectWorkspaceDialog();
      if (selected) {
        handleChange('defaultWorkspace', selected);
      }
    } catch (err) {
      console.error('Failed to pick directory', err);
    }
  };

  const openAddCalendarForm = () => {
    setEditingId(null);
    setFormName('');
    setFormKind('url');
    setFormLocation('');
    setFormEmail('');
    setFormColor(CALENDAR_COLOR_SWATCHES[calendarSources.length % CALENDAR_COLOR_SWATCHES.length]);
    setTestResult(null);
    setIsFormOpen(true);
  };

  const openEditCalendarForm = (src: CalendarSource) => {
    setEditingId(src.id);
    setFormName(src.name);
    setFormKind(src.kind);
    setFormLocation(src.location);
    setFormEmail(src.email || '');
    setFormColor(src.color || CALENDAR_COLOR_SWATCHES[0]);
    setTestResult(null);
    setIsFormOpen(true);
  };

  const handleBrowseICSFile = async () => {
    try {
      const picked = await selectICSFileDialog();
      if (picked) {
        setFormLocation(picked);
        if (!formName.trim()) {
          const base = picked.split(/[/\\]/).pop() || 'Local Calendar';
          setFormName(base.replace(/\.ics$/i, ''));
        }
        setTestResult(null);
      }
    } catch (err) {
      console.error('Failed to pick .ics file', err);
    }
  };

  const handleTestCalendarFeed = async () => {
    if (!formLocation.trim()) {
      setTestResult({ ok: false, message: 'Enter an iCal URL or select a local .ics file first.' });
      return;
    }
    setIsTestingFeed(true);
    setTestResult(null);
    try {
      const count = await testCalendarSource({
        id: editingId || 'test',
        name: formName.trim() || 'Test',
        kind: formKind,
        location: formLocation.trim(),
        color: formColor,
        enabled: true,
        email: formEmail.trim(),
      });
      setTestResult({
        ok: true,
        message: `Connected! Found ${count} event${count === 1 ? '' : 's'} within ±6 months.`,
      });
    } catch (err: any) {
      setTestResult({
        ok: false,
        message: err?.message || String(err) || 'Could not load calendar feed.',
      });
    } finally {
      setIsTestingFeed(false);
    }
  };

  const handleSaveCalendarForm = async () => {
    const loc = formLocation.trim();
    if (!loc || !onSaveCalendarSources) return;
    const name = formName.trim() || (formKind === 'file' ? loc.split(/[/\\]/).pop() || 'Local Calendar' : 'Calendar');

    const email = formEmail.trim();
    let updated: CalendarSource[];
    if (editingId) {
      updated = calendarSources.map((s) =>
        s.id === editingId
          ? { ...s, name, kind: formKind, location: loc, color: formColor, email }
          : s
      );
    } else {
      updated = [
        ...calendarSources,
        {
          id: `cal-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          name,
          kind: formKind,
          location: loc,
          color: formColor,
          enabled: true,
          email,
        },
      ];
    }

    await onSaveCalendarSources(updated);
    setIsFormOpen(false);
    setTestResult(null);
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 1500);
  };

  const handleToggleCalendarEnabled = async (id: string) => {
    if (!onSaveCalendarSources) return;
    const updated = calendarSources.map((s) =>
      s.id === id ? { ...s, enabled: !s.enabled } : s
    );
    await onSaveCalendarSources(updated);
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 1500);
  };

  const handleRemoveCalendar = async (id: string) => {
    if (!onSaveCalendarSources) return;
    const updated = calendarSources.filter((s) => s.id !== id);
    await onSaveCalendarSources(updated);
    if (editingId === id) {
      setIsFormOpen(false);
    }
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 1500);
  };

  const handleAppendTemplateToken = (token: string) => {
    handleChange('calendarNoteTemplate', `${settings.calendarNoteTemplate}${token}`);
  };

  const handleAppendNewNoteTemplateToken = (token: string) => {
    handleChange('newNoteTemplate', `${settings.newNoteTemplate}${token}`);
  };

  const handleAppendNewNoteFilenameToken = (token: string) => {
    handleChange('newNoteFilenamePattern', `${settings.newNoteFilenamePattern}${token}`);
  };

  const handleUpdateNewNoteDateSelection = (val: string) => {
    if (val === '__calendar__') {
      setIsCustomNewNoteDateFormat(false);
      const updated: EditorSettings = {
        ...settings,
        newNoteDateFormatMode: 'calendar',
      };
      setSettings(updated);
      saveSettings(updated);
      onSettingsChanged(updated);
      setSavedNotice(true);
      setTimeout(() => setSavedNotice(false), 1500);
      return;
    }
    if (val === '__custom__') {
      setIsCustomNewNoteDateFormat(true);
      const updated: EditorSettings = {
        ...settings,
        newNoteDateFormatMode: 'custom',
      };
      setSettings(updated);
      saveSettings(updated);
      onSettingsChanged(updated);
      setSavedNotice(true);
      setTimeout(() => setSavedNotice(false), 1500);
      return;
    }
    setIsCustomNewNoteDateFormat(false);
    const updated: EditorSettings = {
      ...settings,
      newNoteDateFormatMode: 'custom',
      newNoteDateFormat: val,
    };
    setSettings(updated);
    saveSettings(updated);
    onSettingsChanged(updated);
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 1500);
  };

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 z-50"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-zinc-900 border border-zinc-700 w-full max-w-2xl rounded-xl shadow-2xl overflow-hidden flex flex-col max-h-[88vh]"
      >
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-zinc-800 bg-zinc-950/60">
          <div className="flex items-center gap-2 text-zinc-100 font-semibold text-sm">
            <Settings className="w-4 h-4 text-blue-400" />
            <span>Preferences & Settings</span>
          </div>
          <button
            onClick={onClose}
            className="p-1 rounded-md text-zinc-400 hover:text-zinc-200 hover:bg-zinc-800 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Modal Body with Sidebar Tabs */}
        <div className="flex-1 flex overflow-hidden">
          {/* Tabs Sidebar */}
          <div className="w-40 bg-zinc-950/40 border-r border-zinc-800 p-2 space-y-1">
            <button
              onClick={() => setActiveTab('general')}
              className={`w-full flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-medium transition-colors ${
                activeTab === 'general'
                  ? 'bg-blue-600/20 text-blue-400 border border-blue-500/30'
                  : 'text-zinc-400 hover:text-zinc-200 hover:bg-zinc-800/50'
              }`}
            >
              <Sliders className="w-3.5 h-3.5" />
              <span>General</span>
            </button>

            <button
              onClick={() => setActiveTab('editor')}
              className={`w-full flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-medium transition-colors ${
                activeTab === 'editor'
                  ? 'bg-blue-600/20 text-blue-400 border border-blue-500/30'
                  : 'text-zinc-400 hover:text-zinc-200 hover:bg-zinc-800/50'
              }`}
            >
              <Type className="w-3.5 h-3.5" />
              <span>Editor</span>
            </button>

            <button
              onClick={() => setActiveTab('notes')}
              className={`w-full flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-medium transition-colors ${
                activeTab === 'notes'
                  ? 'bg-emerald-600/20 text-emerald-400 border border-emerald-500/30'
                  : 'text-zinc-400 hover:text-zinc-200 hover:bg-zinc-800/50'
              }`}
            >
              <FileText className="w-3.5 h-3.5" />
              <span>Notes</span>
            </button>

            <button
              onClick={() => setActiveTab('git')}
              className={`w-full flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-medium transition-colors ${
                activeTab === 'git'
                  ? 'bg-blue-600/20 text-blue-400 border border-blue-500/30'
                  : 'text-zinc-400 hover:text-zinc-200 hover:bg-zinc-800/50'
              }`}
            >
              <GitBranch className="w-3.5 h-3.5" />
              <span>Git</span>
            </button>

            <button
              onClick={() => setActiveTab('calendar')}
              className={`w-full flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-medium transition-colors ${
                activeTab === 'calendar'
                  ? 'bg-blue-600/20 text-blue-400 border border-blue-500/30'
                  : 'text-zinc-400 hover:text-zinc-200 hover:bg-zinc-800/50'
              }`}
            >
              <CalendarDays className="w-3.5 h-3.5" />
              <span>Calendar</span>
            </button>

            <button
              onClick={() => setActiveTab('people')}
              className={`w-full flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-medium transition-colors ${
                activeTab === 'people'
                  ? 'bg-indigo-600/20 text-indigo-400 border border-indigo-500/30'
                  : 'text-zinc-400 hover:text-zinc-200 hover:bg-zinc-800/50'
              }`}
            >
              <Users className="w-3.5 h-3.5" />
              <span>People</span>
            </button>

            <button
              onClick={() => setActiveTab('tasks')}
              className={`w-full flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-medium transition-colors ${
                activeTab === 'tasks'
                  ? 'bg-amber-500/20 text-amber-300 border border-amber-500/30'
                  : 'text-zinc-400 hover:text-zinc-200 hover:bg-zinc-800/50'
              }`}
            >
              <CheckSquare className="w-3.5 h-3.5" />
              <span>Tasks</span>
            </button>
          </div>

          {/* Content Pane */}
          <div className="flex-1 p-5 overflow-y-auto space-y-5 text-xs text-zinc-300">
            {activeTab === 'general' && (
              <div className="space-y-4">
                <div className="flex items-center justify-between pb-3 border-b border-zinc-800/60">
                  <div>
                    <div className="font-medium text-zinc-100">Auto-Save</div>
                    <div className="text-zinc-400 text-[11px]">Automatically save modifications to disk</div>
                  </div>
                  <input
                    type="checkbox"
                    checked={settings.autoSave}
                    onChange={(e) => handleChange('autoSave', e.target.checked)}
                    className="w-4 h-4 rounded bg-zinc-800 border-zinc-700 text-blue-600 focus:ring-0 cursor-pointer"
                  />
                </div>

                <div className="flex items-center justify-between pb-3 border-b border-zinc-800/60">
                  <div>
                    <div className="font-medium text-zinc-100">Auto-Save Trigger</div>
                    <div className="text-zinc-400 text-[11px]">When auto-save should execute</div>
                  </div>
                  <div className="flex items-center gap-1 bg-zinc-950 p-1 rounded-lg border border-zinc-800">
                    <button
                      type="button"
                      onClick={() => handleChange('autoSaveMode', 'blur')}
                      className={`px-3 py-1.5 rounded-md text-xs font-medium transition-all ${
                        settings.autoSaveMode === 'blur'
                          ? 'bg-blue-600 text-white shadow-sm font-semibold'
                          : 'text-zinc-400 hover:text-zinc-200 hover:bg-zinc-850'
                      }`}
                    >
                      On Tab Blur
                    </button>
                    <button
                      type="button"
                      onClick={() => handleChange('autoSaveMode', 'debounce')}
                      className={`px-3 py-1.5 rounded-md text-xs font-medium transition-all ${
                        settings.autoSaveMode === 'debounce'
                          ? 'bg-blue-600 text-white shadow-sm font-semibold'
                          : 'text-zinc-400 hover:text-zinc-200 hover:bg-zinc-850'
                      }`}
                    >
                      Debounced
                    </button>
                  </div>
                </div>

                <div className="space-y-1.5 pb-3 border-b border-zinc-800/60">
                  <div className="font-medium text-zinc-100">Default Workspace Folder</div>
                  <div className="text-zinc-400 text-[11px]">Workspace opened automatically on launch</div>
                  <div className="flex items-center gap-2 mt-1">
                    <input
                      type="text"
                      value={settings.defaultWorkspace}
                      placeholder="e.g. /home/user/notes"
                      onChange={(e) => handleChange('defaultWorkspace', e.target.value)}
                      className="flex-1 bg-zinc-800 border border-zinc-700 rounded px-3 py-1.5 text-zinc-200 text-xs font-mono focus:outline-none focus:border-blue-500"
                    />
                    <button
                      onClick={handleBrowseDefaultWorkspace}
                      className="px-2.5 py-1.5 bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 rounded text-zinc-300 hover:text-white flex items-center gap-1.5 transition-colors"
                      title="Browse Folder"
                    >
                      <FolderOpen className="w-3.5 h-3.5 text-blue-400" />
                      <span>Browse</span>
                    </button>
                  </div>
                </div>

                <div className="flex items-center justify-between pb-3 border-b border-zinc-800/60">
                  <div>
                    <div className="font-medium text-zinc-100">Check for Updates on Startup</div>
                    <div className="text-zinc-400 text-[11px]">Silently check GitHub Releases when launching the app</div>
                  </div>
                  <input
                    type="checkbox"
                    checked={settings.checkUpdatesOnStartup}
                    onChange={(e) => handleChange('checkUpdatesOnStartup', e.target.checked)}
                    className="w-4 h-4 rounded bg-zinc-800 border-zinc-700 text-blue-600 focus:ring-0 cursor-pointer"
                  />
                </div>
              </div>
            )}

            {activeTab === 'editor' && (
              <div className="space-y-4">
                <div className="flex items-center justify-between gap-3 pb-3 border-b border-zinc-800/60">
                  <div>
                    <div className="font-medium text-zinc-100">Editor Font Size</div>
                    <div className="text-zinc-400 text-[11px]">
                      Base text size in Markdown and code editors (10–32 px, default 14 px)
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={settings.fontSize === DEFAULT_EDITOR_FONT_SIZE}
                      onClick={() => handleChange('fontSize', DEFAULT_EDITOR_FONT_SIZE)}
                      title="Reset to default (14 px)"
                      className="flex items-center gap-1 px-2 py-1.5 rounded-lg border border-zinc-700/80 bg-zinc-800/70 text-[11px] text-zinc-300 hover:text-white hover:bg-zinc-700 disabled:opacity-40 disabled:pointer-events-none transition-colors"
                    >
                      <RotateCcw className="w-3 h-3" />
                      <span>Reset</span>
                    </button>
                    <div className="flex items-center gap-1 bg-zinc-950 p-1 rounded-lg border border-zinc-800">
                      <button
                        type="button"
                        disabled={settings.fontSize <= MIN_EDITOR_FONT_SIZE}
                        onClick={() => handleChange('fontSize', stepEditorFontSize(settings.fontSize, -1))}
                        title="Decrease Font Size"
                        className="p-1 rounded text-zinc-300 hover:text-white hover:bg-zinc-800 disabled:opacity-40 disabled:pointer-events-none transition-colors"
                      >
                        <Minus className="w-3.5 h-3.5" />
                      </button>
                      <span className="w-14 text-center font-mono text-xs text-zinc-100 tabular-nums select-none">
                        {settings.fontSize} px
                      </span>
                      <button
                        type="button"
                        disabled={settings.fontSize >= MAX_EDITOR_FONT_SIZE}
                        onClick={() => handleChange('fontSize', stepEditorFontSize(settings.fontSize, 1))}
                        title="Increase Font Size"
                        className="p-1 rounded text-zinc-300 hover:text-white hover:bg-zinc-800 disabled:opacity-40 disabled:pointer-events-none transition-colors"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-between pb-3 border-b border-zinc-800/60">
                  <div>
                    <div className="font-medium text-zinc-100">Ctrl + Mouse Wheel Font Zoom</div>
                    <div className="text-zinc-400 text-[11px]">
                      Hold Ctrl and scroll over an editor pane to resize text
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={settings.fontSizeWheelZoom}
                    onChange={(e) => handleChange('fontSizeWheelZoom', e.target.checked)}
                    className="w-4 h-4 rounded bg-zinc-800 border-zinc-700 text-blue-600 focus:ring-0 cursor-pointer"
                  />
                </div>

                <div className="flex items-center justify-between pb-3 border-b border-zinc-800/60">
                  <div>
                    <div className="font-medium text-zinc-100">Ctrl + / - / 0 Font Zoom Shortcuts</div>
                    <div className="text-zinc-400 text-[11px]">
                      Use Ctrl++ and Ctrl+- to resize editor text, and Ctrl+0 to reset to 14 px
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={settings.fontSizeKeyboardZoom}
                    onChange={(e) => handleChange('fontSizeKeyboardZoom', e.target.checked)}
                    className="w-4 h-4 rounded bg-zinc-800 border-zinc-700 text-blue-600 focus:ring-0 cursor-pointer"
                  />
                </div>

                <div className="flex items-center justify-between pb-3 border-b border-zinc-800/60">
                  <div>
                    <div className="font-medium text-zinc-100">Line Numbers</div>
                    <div className="text-zinc-400 text-[11px]">Show gutter line numbers in code editor</div>
                  </div>
                  <input
                    type="checkbox"
                    checked={settings.lineNumbers}
                    onChange={(e) => handleChange('lineNumbers', e.target.checked)}
                    className="w-4 h-4 rounded bg-zinc-800 border-zinc-700 text-blue-600 focus:ring-0 cursor-pointer"
                  />
                </div>

                <div className="flex items-center justify-between pb-3 border-b border-zinc-800/60">
                  <div>
                    <div className="font-medium text-zinc-100">Word Wrap</div>
                    <div className="text-zinc-400 text-[11px]">Soft wrap long lines of markdown text</div>
                  </div>
                  <input
                    type="checkbox"
                    checked={settings.wordWrap}
                    onChange={(e) => handleChange('wordWrap', e.target.checked)}
                    className="w-4 h-4 rounded bg-zinc-800 border-zinc-700 text-blue-600 focus:ring-0 cursor-pointer"
                  />
                </div>

                <div className="flex items-center justify-between pb-3 border-b border-zinc-800/60">
                  <div>
                    <div className="font-medium text-zinc-100">Smart Typography</div>
                    <div className="text-zinc-400 text-[11px]">
                      Replace arrows (--&gt; →, =&gt; ⇒), dashes, math &amp; symbols on Space in WYSIWYG mode
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={settings.smartTypography}
                    onChange={(e) => handleChange('smartTypography', e.target.checked)}
                    className="w-4 h-4 rounded bg-zinc-800 border-zinc-700 text-blue-600 focus:ring-0 cursor-pointer"
                  />
                </div>

                <div className="space-y-2 pb-3 border-b border-zinc-800/60">
                  <div>
                    <div className="font-medium text-zinc-100">Spell Check Language</div>
                    <div className="text-zinc-400 text-[11px]">
                      Offline spell checking (right-click underlined words for suggestions or to add to dictionary)
                    </div>
                  </div>
                  <div className="inline-flex items-center gap-1 bg-zinc-950 p-1 rounded-lg border border-zinc-800">
                    {(
                      [
                        { id: 'both', label: 'EN + DE' },
                        { id: 'en', label: 'English' },
                        { id: 'de', label: 'Deutsch' },
                        { id: 'off', label: 'Off' },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => handleChange('spellcheckMode', opt.id)}
                        className={`px-3 py-1.5 rounded-md text-xs font-medium transition-all ${
                          settings.spellcheckMode === opt.id
                            ? 'bg-blue-600 text-white shadow-sm font-semibold'
                            : 'text-zinc-400 hover:text-zinc-200 hover:bg-zinc-800/60'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {activeTab === 'notes' && (
              <div className="space-y-4">
                {/* Predefined New Note Folder (Per Workspace) */}
                <div className="space-y-3 pb-4 border-b border-zinc-800/60">
                  {workspacePath ? (
                    <>
                      <div className="flex items-center justify-between gap-3">
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="font-medium text-zinc-100">
                              Create New Notes in a Predefined Folder
                            </span>
                            <span className="px-1.5 py-0.5 rounded text-[10px] font-medium bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                              {workspaceDisplayName}
                            </span>
                          </div>
                          <div className="text-zinc-400 text-[11px]">
                            Ctrl+N, File &rarr; New File, and Tab + create files directly on disk in this folder, auto-creating missing subfolders
                          </div>
                        </div>
                        <input
                          type="checkbox"
                          checked={resolvedWorkspaceNewNoteFolder.enabled}
                          onChange={(e) =>
                            handleUpdateWorkspaceNewNoteFolder({ enabled: e.target.checked })
                          }
                          className="w-4 h-4 rounded bg-zinc-800 border-zinc-700 text-emerald-600 focus:ring-0 cursor-pointer shrink-0"
                        />
                      </div>

                      {resolvedWorkspaceNewNoteFolder.enabled && (() => {
                        const folderValidation = validateNewNoteFolderPattern(
                          resolvedWorkspaceNewNoteFolder.folderPattern
                        );
                        const previewTarget = folderValidation.valid
                          ? buildPredefinedNoteTarget({
                              folderPattern: resolvedWorkspaceNewNoteFolder.folderPattern,
                              collisionBehavior: resolvedWorkspaceNewNoteFolder.collisionBehavior,
                              config: {
                                useDatedFilename: settings.newNoteUseDatedFilename,
                                dateFormatMode: settings.newNoteDateFormatMode,
                                customDateFormat: settings.newNoteDateFormat,
                                calendarDateFormat: settings.calendarNoteDateFormat,
                                filenamePattern: settings.newNoteFilenamePattern,
                              },
                              treeRoot: workspaceTree,
                            })
                          : null;
                        const folderExists =
                          previewTarget && previewTarget.folderPath
                            ? doesPathExistInTree(workspaceTree, previewTarget.folderPath)
                            : true;

                        return (
                          <div className="space-y-3 pt-1">
                            <div className="space-y-1.5">
                              <div className="flex items-center gap-1.5">
                                <input
                                  type="text"
                                  value={resolvedWorkspaceNewNoteFolder.folderPattern}
                                  onChange={(e) =>
                                    handleUpdateWorkspaceNewNoteFolder({
                                      folderPattern: e.target.value,
                                    })
                                  }
                                  placeholder="diary/{{year}}/{{year}}-{{month}}"
                                  className="flex-1 min-w-0 bg-zinc-950 border border-zinc-700 rounded-lg px-2.5 py-1.5 text-xs font-mono text-zinc-200 placeholder:text-zinc-500 focus:outline-none focus:border-emerald-500"
                                />
                                <button
                                  type="button"
                                  onClick={() => {
                                    setIsNewNoteFolderPickerOpen((v) => !v);
                                    setNewNoteFolderFilter('');
                                  }}
                                  className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-xs font-medium transition-colors shrink-0 ${
                                    isNewNoteFolderPickerOpen
                                      ? 'bg-emerald-600/20 text-emerald-300 border-emerald-500/40'
                                      : 'bg-zinc-800 hover:bg-zinc-700 text-zinc-200 border-zinc-700'
                                  }`}
                                >
                                  <Folder className="w-3.5 h-3.5 text-emerald-400" />
                                  <span>Pick Folder</span>
                                  <ChevronDown
                                    className={`w-3 h-3 transition-transform ${
                                      isNewNoteFolderPickerOpen ? 'rotate-180' : ''
                                    }`}
                                  />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => void handleBrowseWorkspaceNewNoteFolder()}
                                  title="Browse with native folder dialog"
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-200 border border-zinc-700 text-xs font-medium transition-colors shrink-0"
                                >
                                  <FolderOpen className="w-3.5 h-3.5 text-blue-400" />
                                  <span>Browse...</span>
                                </button>
                              </div>

                              {isNewNoteFolderPickerOpen && (
                                <div className="rounded-lg border border-zinc-700 bg-zinc-950 overflow-hidden">
                                  <div className="p-2 border-b border-zinc-800 relative">
                                    <input
                                      type="text"
                                      value={newNoteFolderFilter}
                                      onChange={(e) => setNewNoteFolderFilter(e.target.value)}
                                      placeholder="Filter workspace folders..."
                                      autoFocus
                                      className="w-full bg-zinc-900 border border-zinc-700 rounded pl-7 pr-2 py-1 text-[11px] text-zinc-200 focus:outline-none focus:border-emerald-500"
                                    />
                                    <Search className="w-3 h-3 text-zinc-500 absolute left-4 top-3.5" />
                                  </div>
                                  <div className="max-h-36 overflow-y-auto p-1 space-y-0.5">
                                    {filteredNewNoteWorkspaceFolders.length === 0 ? (
                                      <div className="px-2.5 py-3 text-center text-[11px] text-zinc-500">
                                        {workspaceFolders.length === 0
                                          ? 'No subfolders exist in this workspace yet.'
                                          : 'No matching folders.'}
                                      </div>
                                    ) : (
                                      filteredNewNoteWorkspaceFolders.map((entry) => (
                                        <button
                                          key={entry.path}
                                          type="button"
                                          onClick={() => {
                                            handleUpdateWorkspaceNewNoteFolder({
                                              folderPattern: entry.path,
                                            });
                                            setIsNewNoteFolderPickerOpen(false);
                                          }}
                                          className="w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded text-left text-xs text-zinc-300 hover:bg-zinc-800 transition-colors"
                                        >
                                          <span className="flex items-center gap-2 min-w-0">
                                            <Folder className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                                            <span className="font-mono text-[11px] truncate">
                                              {entry.path}
                                            </span>
                                          </span>
                                          <span className="text-[10px] font-mono text-zinc-500 shrink-0">
                                            {entry.mdCount} .md
                                          </span>
                                        </button>
                                      ))
                                    )}
                                  </div>
                                </div>
                              )}

                              {newNoteFolderBrowseError && (
                                <div className="flex items-start gap-1.5 px-2.5 py-2 rounded-lg bg-amber-500/10 border border-amber-500/30 text-amber-300 text-[11px]">
                                  <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                                  <span>{newNoteFolderBrowseError}</span>
                                </div>
                              )}

                              {!folderValidation.valid && (
                                <div className="flex items-start gap-1.5 px-2.5 py-2 rounded-lg bg-amber-500/10 border border-amber-500/30 text-amber-300 text-[11px]">
                                  <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                                  <span>{folderValidation.error}</span>
                                </div>
                              )}

                              {/* Preset buttons */}
                              <div className="flex flex-wrap items-center gap-1 pt-0.5">
                                <span className="text-[10px] text-zinc-500 mr-1">Examples:</span>
                                {NEW_NOTE_FOLDER_PRESETS.map((preset) => (
                                  <button
                                    key={preset.pattern}
                                    type="button"
                                    onClick={() =>
                                      handleUpdateWorkspaceNewNoteFolder({
                                        folderPattern: preset.pattern,
                                      })
                                    }
                                    title={preset.pattern}
                                    className="px-1.5 py-0.5 rounded bg-zinc-800/80 hover:bg-zinc-700 border border-zinc-700/70 text-[10px] text-zinc-300 hover:text-white transition-colors"
                                  >
                                    {preset.label}
                                  </button>
                                ))}
                              </div>

                              {/* Token chips */}
                              <div className="flex flex-wrap items-center gap-1">
                                {NEW_NOTE_FOLDER_PLACEHOLDERS.map((item) => (
                                  <button
                                    key={item.token}
                                    type="button"
                                    onClick={() => handleAppendNewNoteFolderToken(item.token)}
                                    title={`${item.description}${item.alias ? ` (alias: ${item.alias})` : ''} (click to append)`}
                                    className="px-1.5 py-0.5 rounded bg-zinc-800/80 hover:bg-zinc-700 border border-zinc-700/70 text-[10px] font-mono text-emerald-300 transition-colors"
                                  >
                                    {item.token}
                                  </button>
                                ))}
                                <span className="text-[10px] text-zinc-500 ml-1">
                                  Aliases: <code className="font-mono">[YEAR]</code>,{' '}
                                  <code className="font-mono">[MONTH]</code>,{' '}
                                  <code className="font-mono">[DAY]</code>
                                </span>
                              </div>
                            </div>

                            {/* Collision Behavior */}
                            <div className="flex items-center justify-between gap-3">
                              <div>
                                <div className="font-medium text-zinc-100">
                                  When Filename Already Exists
                                </div>
                                <div className="text-zinc-400 text-[11px]">
                                  Choose whether Ctrl+N creates a numbered copy or opens the existing note
                                </div>
                              </div>
                              <div className="inline-flex rounded-lg bg-zinc-950 border border-zinc-800 p-0.5 shrink-0">
                                {(
                                  [
                                    { id: 'increment', label: 'Create Numbered Copy' },
                                    { id: 'open-existing', label: 'Open Existing Note' },
                                  ] as const
                                ).map((opt) => (
                                  <button
                                    key={opt.id}
                                    type="button"
                                    onClick={() =>
                                      handleUpdateWorkspaceNewNoteFolder({
                                        collisionBehavior: opt.id,
                                      })
                                    }
                                    className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors ${
                                      resolvedWorkspaceNewNoteFolder.collisionBehavior === opt.id
                                        ? 'bg-emerald-600 text-white'
                                        : 'text-zinc-400 hover:text-zinc-200 hover:bg-zinc-800/60'
                                    }`}
                                  >
                                    {opt.label}
                                  </button>
                                ))}
                              </div>
                            </div>

                            {/* Live Path Preview */}
                            {previewTarget && (
                              <div className="px-2.5 py-2 rounded-lg bg-zinc-950/70 border border-zinc-800 text-[11px] space-y-0.5">
                                <div className="flex items-center gap-1.5 text-zinc-300 flex-wrap">
                                  <span className="text-zinc-500">Next note path:</span>
                                  <code className="font-mono text-emerald-300">
                                    {previewTarget.relativePath}
                                  </code>
                                </div>
                                <div className="text-[10px] text-zinc-500">
                                  {previewTarget.shouldOpenExisting
                                    ? 'Note already exists today; Ctrl+N will open it.'
                                    : previewTarget.folderPath
                                    ? folderExists
                                      ? 'Target folder exists in this workspace.'
                                      : 'Target folder does not exist yet; missing subfolders will be created automatically.'
                                    : 'Notes will be created in the workspace root.'}
                                </div>
                              </div>
                            )}
                          </div>
                        );
                      })()}
                    </>
                  ) : (
                    <div className="p-3 rounded-lg bg-zinc-950/70 border border-zinc-800 text-[11px] text-zinc-400">
                      Open a workspace to configure a predefined folder for new notes.
                    </div>
                  )}
                </div>

                {/* Dated New Note Filenames */}
                <div className="space-y-3 pb-4 border-b border-zinc-800/60">
                  <div className="flex items-center justify-between">
                    <div>
                      <div className="font-medium text-zinc-100">Prefix New Notes with Date</div>
                      <div className="text-zinc-400 text-[11px]">
                        Pre-fill today&apos;s generated date in Explorer &ldquo;New File&rdquo; and Ctrl+N tabs
                      </div>
                    </div>
                    <input
                      type="checkbox"
                      checked={settings.newNoteUseDatedFilename}
                      onChange={(e) => handleChange('newNoteUseDatedFilename', e.target.checked)}
                      className="w-4 h-4 rounded bg-zinc-800 border-zinc-700 text-emerald-600 focus:ring-0 cursor-pointer"
                    />
                  </div>

                  {settings.newNoteUseDatedFilename && (
                    <div className="space-y-3 pt-1">
                      <div className="flex items-center justify-between gap-3">
                        <div>
                          <div className="font-medium text-zinc-100">Date Format</div>
                          <div className="text-zinc-400 text-[11px]">
                            Syncs with Calendar Dated Notes by default so new notes appear in the Calendar sidebar
                          </div>
                        </div>
                        <div className="relative shrink-0">
                          <select
                            value={
                              settings.newNoteDateFormatMode === 'calendar'
                                ? '__calendar__'
                                : isCustomNewNoteDateFormat
                                  ? '__custom__'
                                  : settings.newNoteDateFormat || DEFAULT_CALENDAR_NOTE_DATE_FORMAT
                            }
                            onChange={(e) => handleUpdateNewNoteDateSelection(e.target.value)}
                            className="appearance-none bg-zinc-800 border border-zinc-700 rounded-lg pl-3 pr-8 py-1.5 text-zinc-100 focus:outline-none focus:border-emerald-500 text-xs cursor-pointer"
                          >
                            <option value="__calendar__" className="bg-zinc-900">
                              Sync with Calendar ({settings.calendarNoteDateFormat || DEFAULT_CALENDAR_NOTE_DATE_FORMAT})
                            </option>
                            {CALENDAR_NOTE_DATE_PRESETS.map((preset) => (
                              <option key={preset.id} value={preset.id} className="bg-zinc-900">
                                {preset.label}
                              </option>
                            ))}
                            <option value="__custom__" className="bg-zinc-900">
                              Custom pattern...
                            </option>
                          </select>
                          <ChevronDown className="w-3.5 h-3.5 text-zinc-400 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                        </div>
                      </div>

                      {settings.newNoteDateFormatMode === 'custom' && isCustomNewNoteDateFormat && (
                        <div className="space-y-1">
                          <input
                            type="text"
                            value={settings.newNoteDateFormat}
                            onChange={(e) => handleChange('newNoteDateFormat', e.target.value)}
                            placeholder="e.g. YYYY-MM-DD or DD.MM.YYYY"
                            className="w-full bg-zinc-800 border border-zinc-700 rounded px-2.5 py-1.5 text-zinc-100 text-xs font-mono focus:outline-none focus:border-emerald-500"
                          />
                          {!formatSampleDatePattern(settings.newNoteDateFormat || '') && (
                            <div className="text-[11px] text-amber-300 flex items-center gap-1.5">
                              <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                              <span>Pattern must include YYYY, MM, and DD tokens. Falling back to YYYY-MM-DD.</span>
                            </div>
                          )}
                        </div>
                      )}

                      <div className="space-y-1.5">
                        <div className="flex items-start justify-between gap-3">
                          <div>
                            <div className="flex items-center gap-2">
                              <span className="font-medium text-zinc-100">Filename Pattern</span>
                              {settings.newNoteFilenamePattern !== DEFAULT_NEW_NOTE_FILENAME_PATTERN && (
                                <span className="px-1.5 py-0.5 rounded text-[10px] font-medium bg-amber-500/15 text-amber-300 border border-amber-500/30">
                                  Customized
                                </span>
                              )}
                            </div>
                            <div className="text-zinc-400 text-[11px]">
                              Press Enter without a title in Explorer to create a date-only note
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              handleChange('newNoteFilenamePattern', DEFAULT_NEW_NOTE_FILENAME_PATTERN)
                            }
                            disabled={settings.newNoteFilenamePattern === DEFAULT_NEW_NOTE_FILENAME_PATTERN}
                            className={`shrink-0 flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-medium border transition-colors ${
                              settings.newNoteFilenamePattern === DEFAULT_NEW_NOTE_FILENAME_PATTERN
                                ? 'bg-zinc-900 border-zinc-800 text-zinc-500 cursor-default'
                                : 'bg-zinc-800 hover:bg-zinc-700 border-zinc-700 text-zinc-200 hover:text-white cursor-pointer'
                            }`}
                            title="Restore default filename pattern"
                          >
                            <RotateCcw className="w-3 h-3" />
                            <span>Reset to Default</span>
                          </button>
                        </div>

                        <input
                          type="text"
                          value={settings.newNoteFilenamePattern}
                          onChange={(e) => handleChange('newNoteFilenamePattern', e.target.value)}
                          placeholder={DEFAULT_NEW_NOTE_FILENAME_PATTERN}
                          className="w-full bg-zinc-800 border border-zinc-700 rounded px-2.5 py-1.5 text-zinc-200 text-xs font-mono focus:outline-none focus:border-emerald-500"
                        />

                        <div className="flex flex-wrap gap-1">
                          {NEW_NOTE_FILENAME_PLACEHOLDERS.map((item) => (
                            <button
                              key={item.token}
                              type="button"
                              onClick={() => handleAppendNewNoteFilenameToken(item.token)}
                              title={`${item.description} (click to append)`}
                              className="px-1.5 py-0.5 rounded bg-zinc-800/80 hover:bg-zinc-700 border border-zinc-700/70 text-[10px] font-mono text-emerald-300 transition-colors"
                            >
                              {item.token}
                            </button>
                          ))}
                        </div>

                        {(() => {
                          const effectiveDateFmt = resolveNewNoteDateFormat({
                            dateFormatMode: settings.newNoteDateFormatMode,
                            customDateFormat: settings.newNoteDateFormat,
                            calendarDateFormat: settings.calendarNoteDateFormat,
                          });
                          const previewWithTitle = buildNoteFilenameFromPattern(
                            settings.newNoteFilenamePattern,
                            effectiveDateFmt,
                            'Project Notes'
                          );
                          const previewDateOnly = buildNoteFilenameFromPattern(
                            settings.newNoteFilenamePattern,
                            effectiveDateFmt,
                            ''
                          );
                          return (
                            <div className="text-[11px] text-zinc-400 space-y-0.5 pt-0.5">
                              <div>
                                With title:{' '}
                                <code className="text-zinc-200 font-mono">{previewWithTitle}</code>
                              </div>
                              <div>
                                Date only:{' '}
                                <code className="text-zinc-200 font-mono">{previewDateOnly}</code>
                              </div>
                            </div>
                          );
                        })()}
                      </div>
                    </div>
                  )}
                </div>

                {/* Default New Note Template */}
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <div>
                      <div className="font-medium text-zinc-100">Apply Default Template to New Notes</div>
                      <div className="text-zinc-400 text-[11px]">
                        Populate new Markdown notes created via Explorer or Ctrl+N with a starter template
                      </div>
                    </div>
                    <input
                      type="checkbox"
                      checked={settings.newNoteUseTemplate}
                      onChange={(e) => handleChange('newNoteUseTemplate', e.target.checked)}
                      className="w-4 h-4 rounded bg-zinc-800 border-zinc-700 text-emerald-600 focus:ring-0 cursor-pointer"
                    />
                  </div>

                  {settings.newNoteUseTemplate && (
                    <div className="space-y-1.5">
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="font-medium text-zinc-100">New Note Markdown Template</span>
                            {settings.newNoteTemplate !== DEFAULT_NEW_NOTE_TEMPLATE && (
                              <span className="px-1.5 py-0.5 rounded text-[10px] font-medium bg-amber-500/15 text-amber-300 border border-amber-500/30">
                                Customized
                              </span>
                            )}
                          </div>
                          <div className="text-zinc-400 text-[11px]">
                            Empty {'{{title}}'} strips its separator cleanly (so {'{{date}} - {{title}}'} becomes today&apos;s date)
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleChange('newNoteTemplate', DEFAULT_NEW_NOTE_TEMPLATE)}
                          disabled={settings.newNoteTemplate === DEFAULT_NEW_NOTE_TEMPLATE}
                          className={`shrink-0 flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-medium border transition-colors ${
                            settings.newNoteTemplate === DEFAULT_NEW_NOTE_TEMPLATE
                              ? 'bg-zinc-900 border-zinc-800 text-zinc-500 cursor-default'
                              : 'bg-zinc-800 hover:bg-zinc-700 border-zinc-700 text-zinc-200 hover:text-white cursor-pointer'
                          }`}
                          title="Restore default note template"
                        >
                          <RotateCcw className="w-3 h-3" />
                          <span>Reset to Default</span>
                        </button>
                      </div>

                      <textarea
                        value={settings.newNoteTemplate}
                        onChange={(e) => handleChange('newNoteTemplate', e.target.value)}
                        rows={9}
                        spellCheck={false}
                        className="w-full bg-zinc-950 border border-zinc-700 rounded-lg p-2.5 text-[11px] font-mono text-zinc-200 focus:outline-none focus:border-emerald-500 leading-relaxed"
                      />

                      <div className="flex flex-wrap gap-1 pt-0.5">
                        {NEW_NOTE_TEMPLATE_PLACEHOLDERS.map((item) => (
                          <button
                            key={item.token}
                            type="button"
                            onClick={() => handleAppendNewNoteTemplateToken(item.token)}
                            title={`${item.description} (click to append)`}
                            className="px-1.5 py-0.5 rounded bg-zinc-800/80 hover:bg-zinc-700 border border-zinc-700/70 text-[10px] font-mono text-emerald-300 transition-colors"
                          >
                            {item.token}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            )}

            {activeTab === 'git' && (
              <div className="space-y-4">
                <div className="flex items-center justify-between pb-3 border-b border-zinc-800/60">
                  <div>
                    <div className="font-medium text-zinc-100">Auto-Refresh Git Status</div>
                    <div className="text-zinc-400 text-[11px]">Regularly poll repository for uncommitted changes</div>
                  </div>
                  <input
                    type="checkbox"
                    checked={settings.gitAutoRefresh}
                    onChange={(e) => handleChange('gitAutoRefresh', e.target.checked)}
                    className="w-4 h-4 rounded bg-zinc-800 border-zinc-700 text-blue-600 focus:ring-0 cursor-pointer"
                  />
                </div>
              </div>
            )}

            {activeTab === 'calendar' && (
              <div className="space-y-5">
                {/* Calendar Sources Section */}
                <div className="space-y-2.5 pb-4 border-b border-zinc-800/60">
                  <div className="flex items-center justify-between">
                    <div>
                      <div className="font-medium text-zinc-100">iCal Calendar Sources</div>
                      <div className="text-zinc-400 text-[11px]">
                        Stored globally in app config (never inside your workspace Git repo)
                      </div>
                    </div>
                    {!isFormOpen && (
                      <button
                        type="button"
                        onClick={openAddCalendarForm}
                        className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-[11px] font-medium transition-colors"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Add Calendar</span>
                      </button>
                    )}
                  </div>

                  {/* Configured Calendars List */}
                  {calendarSources.length === 0 && !isFormOpen ? (
                    <div className="rounded-lg border border-dashed border-zinc-800 bg-zinc-950/40 p-3 text-center text-[11px] text-zinc-500">
                      No calendars added yet. Click &ldquo;Add Calendar&rdquo; to subscribe to an .ics / webcal:// URL or pick a local .ics file.
                    </div>
                  ) : (
                    <div className="space-y-1.5">
                      {calendarSources.map((src) => (
                        <div
                          key={src.id}
                          className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-zinc-950/60 border border-zinc-800"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <input
                              type="checkbox"
                              checked={src.enabled}
                              onChange={() => void handleToggleCalendarEnabled(src.id)}
                              title={src.enabled ? 'Disable feed' : 'Enable feed'}
                              className="w-3.5 h-3.5 rounded bg-zinc-800 border-zinc-700 text-blue-600 focus:ring-0 cursor-pointer shrink-0"
                            />
                            <span
                              className="w-2.5 h-2.5 rounded-full shrink-0"
                              style={{ backgroundColor: src.color || '#3b82f6' }}
                            />
                            <div className="min-w-0">
                              <div className="font-medium text-zinc-100 truncate">{src.name}</div>
                              <div className="text-[10px] text-zinc-500 font-mono truncate max-w-[260px]">
                                {maskCalendarLocation(src.kind, src.location)}
                              </div>
                            </div>
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => openEditCalendarForm(src)}
                              title="Edit calendar"
                              className="p-1.5 rounded text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800 transition-colors"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleRemoveCalendar(src.id)}
                              title="Remove calendar"
                              className="p-1.5 rounded text-zinc-400 hover:text-red-400 hover:bg-zinc-800 transition-colors"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Add / Edit Calendar Form */}
                  {isFormOpen && (
                    <div className="rounded-lg border border-zinc-700 bg-zinc-950/80 p-3.5 space-y-3">
                      <div className="flex items-center justify-between">
                        <span className="font-medium text-zinc-100">
                          {editingId ? 'Edit Calendar Source' : 'New Calendar Source'}
                        </span>
                        <div className="flex items-center gap-1 bg-zinc-900 p-0.5 rounded-md border border-zinc-800">
                          <button
                            type="button"
                            onClick={() => {
                              setFormKind('url');
                              setTestResult(null);
                            }}
                            className={`flex items-center gap-1 px-2 py-1 rounded text-[11px] font-medium transition-colors ${
                              formKind === 'url'
                                ? 'bg-blue-600 text-white'
                                : 'text-zinc-400 hover:text-zinc-200'
                            }`}
                          >
                            <Link className="w-3 h-3" />
                            <span>Remote URL</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setFormKind('file');
                              setTestResult(null);
                            }}
                            className={`flex items-center gap-1 px-2 py-1 rounded text-[11px] font-medium transition-colors ${
                              formKind === 'file'
                                ? 'bg-blue-600 text-white'
                                : 'text-zinc-400 hover:text-zinc-200'
                            }`}
                          >
                            <FileText className="w-3 h-3" />
                            <span>Local .ics</span>
                          </button>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        <div className="space-y-1">
                          <label className="text-[11px] text-zinc-400">Name</label>
                          <input
                            type="text"
                            value={formName}
                            onChange={(e) => setFormName(e.target.value)}
                            placeholder="e.g. Work, Personal"
                            className="w-full bg-zinc-800 border border-zinc-700 rounded px-2.5 py-1.5 text-zinc-100 text-xs focus:outline-none focus:border-blue-500"
                          />
                        </div>

                        <div className="space-y-1">
                          <label className="text-[11px] text-zinc-400">Color</label>
                          <div className="flex items-center gap-2 py-1.5">
                            {CALENDAR_COLOR_SWATCHES.map((swatch) => (
                              <button
                                key={swatch}
                                type="button"
                                onClick={() => setFormColor(swatch)}
                                className={`w-5 h-5 rounded-full transition-transform ${
                                  formColor === swatch
                                    ? 'ring-2 ring-white ring-offset-2 ring-offset-zinc-950 scale-110'
                                    : 'opacity-80 hover:opacity-100'
                                }`}
                                style={{ backgroundColor: swatch }}
                                title={swatch}
                              />
                            ))}
                          </div>
                        </div>
                      </div>

                      <div className="space-y-1">
                        <label className="text-[11px] text-zinc-400">
                          {formKind === 'url'
                            ? 'iCal Feed URL (https:// or webcal://)'
                            : 'Local .ics File Path'}
                        </label>
                        <div className="flex items-center gap-2">
                          <input
                            type="text"
                            value={formLocation}
                            onChange={(e) => {
                              setFormLocation(e.target.value);
                              setTestResult(null);
                            }}
                            placeholder={
                              formKind === 'url'
                                ? 'https://calendar.google.com/calendar/ical/.../basic.ics'
                                : '/home/user/calendars/work.ics'
                            }
                            className="flex-1 bg-zinc-800 border border-zinc-700 rounded px-2.5 py-1.5 text-zinc-100 text-xs font-mono focus:outline-none focus:border-blue-500"
                          />
                          {formKind === 'file' && (
                            <button
                              type="button"
                              onClick={() => void handleBrowseICSFile()}
                              className="px-2.5 py-1.5 bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 rounded text-zinc-200 flex items-center gap-1 transition-colors shrink-0"
                            >
                              <FolderOpen className="w-3.5 h-3.5 text-blue-400" />
                              <span>Browse</span>
                            </button>
                          )}
                        </div>
                      </div>

                      <div className="space-y-1">
                        <label className="text-[11px] text-zinc-400">
                          My Email for RSVP matching (optional)
                        </label>
                        <input
                          type="text"
                          value={formEmail}
                          onChange={(e) => setFormEmail(e.target.value)}
                          placeholder="Auto-detected for Google Calendar; enter for Outlook/iCloud/local .ics"
                          className="w-full bg-zinc-800 border border-zinc-700 rounded px-2.5 py-1.5 text-zinc-100 text-xs font-mono focus:outline-none focus:border-blue-500"
                        />
                      </div>

                      {testResult && (
                        <div
                          className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded text-[11px] ${
                            testResult.ok
                              ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                              : 'bg-red-500/15 text-red-300 border border-red-500/30'
                          }`}
                        >
                          {testResult.ok ? (
                            <Check className="w-3.5 h-3.5 shrink-0" />
                          ) : (
                            <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                          )}
                          <span>{testResult.message}</span>
                        </div>
                      )}

                      <div className="flex items-center justify-between pt-1">
                        <button
                          type="button"
                          onClick={() => void handleTestCalendarFeed()}
                          disabled={isTestingFeed || !formLocation.trim()}
                          className="flex items-center gap-1.5 px-2.5 py-1.5 rounded bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 text-zinc-200 text-[11px] font-medium disabled:opacity-40 transition-colors"
                        >
                          {isTestingFeed && <Loader2 className="w-3 h-3 animate-spin" />}
                          <span>Test Feed</span>
                        </button>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setIsFormOpen(false);
                              setTestResult(null);
                            }}
                            className="px-2.5 py-1.5 rounded text-zinc-400 hover:text-zinc-200 hover:bg-zinc-800 text-[11px]"
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleSaveCalendarForm()}
                            disabled={!formLocation.trim()}
                            className="px-3 py-1.5 rounded bg-blue-600 hover:bg-blue-500 text-white text-[11px] font-medium disabled:opacity-40 transition-colors"
                          >
                            {editingId ? 'Save Changes' : 'Add Calendar'}
                          </button>
                        </div>
                      </div>
                    </div>
                  )}
                </div>

                {/* Sync & Display Preferences */}
                <div className="space-y-3 pb-4 border-b border-zinc-800/60">
                  <div className="flex items-center justify-between">
                    <div>
                      <div className="font-medium text-zinc-100">Auto-Sync Interval</div>
                      <div className="text-zinc-400 text-[11px]">Background refresh cadence for remote feeds</div>
                    </div>
                    <div className="relative">
                      <select
                        value={settings.calendarSyncIntervalMin}
                        onChange={(e) => handleChange('calendarSyncIntervalMin', Number(e.target.value))}
                        className="appearance-none bg-zinc-800 border border-zinc-700 rounded-lg pl-3 pr-8 py-1.5 text-zinc-100 focus:outline-none focus:border-blue-500 text-xs cursor-pointer"
                      >
                        <option value={5} className="bg-zinc-900">Every 5 minutes</option>
                        <option value={15} className="bg-zinc-900">Every 15 minutes</option>
                        <option value={30} className="bg-zinc-900">Every 30 minutes</option>
                        <option value={60} className="bg-zinc-900">Every 60 minutes</option>
                        <option value={0} className="bg-zinc-900">Manual only</option>
                      </select>
                      <ChevronDown className="w-3.5 h-3.5 text-zinc-400 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    </div>
                  </div>

                  <div className="flex items-center justify-between">
                    <div>
                      <div className="font-medium text-zinc-100">Week Starts On</div>
                      <div className="text-zinc-400 text-[11px]">First column of the mini month calendar</div>
                    </div>
                    <div className="flex items-center gap-1 bg-zinc-950 p-1 rounded-lg border border-zinc-800">
                      <button
                        type="button"
                        onClick={() => handleChange('calendarWeekStartsOn', 'monday')}
                        className={`px-3 py-1 rounded-md text-xs font-medium transition-all ${
                          settings.calendarWeekStartsOn === 'monday'
                            ? 'bg-blue-600 text-white'
                            : 'text-zinc-400 hover:text-zinc-200'
                        }`}
                      >
                        Monday
                      </button>
                      <button
                        type="button"
                        onClick={() => handleChange('calendarWeekStartsOn', 'sunday')}
                        className={`px-3 py-1 rounded-md text-xs font-medium transition-all ${
                          settings.calendarWeekStartsOn === 'sunday'
                            ? 'bg-blue-600 text-white'
                            : 'text-zinc-400 hover:text-zinc-200'
                        }`}
                      >
                        Sunday
                      </button>
                    </div>
                  </div>

                  <div className="flex items-center justify-between">
                    <div>
                      <div className="font-medium text-zinc-100">Time Format</div>
                      <div className="text-zinc-400 text-[11px]">Clock format in the calendar and generated notes</div>
                    </div>
                    <div className="flex items-center gap-1 bg-zinc-950 p-1 rounded-lg border border-zinc-800">
                      <button
                        type="button"
                        onClick={() => handleChange('calendarTimeFormat', '24h')}
                        className={`px-3 py-1 rounded-md text-xs font-medium transition-all ${
                          settings.calendarTimeFormat === '24h'
                            ? 'bg-blue-600 text-white'
                            : 'text-zinc-400 hover:text-zinc-200'
                        }`}
                      >
                        24h (14:30)
                      </button>
                      <button
                        type="button"
                        onClick={() => handleChange('calendarTimeFormat', '12h')}
                        className={`px-3 py-1 rounded-md text-xs font-medium transition-all ${
                          settings.calendarTimeFormat === '12h'
                            ? 'bg-blue-600 text-white'
                            : 'text-zinc-400 hover:text-zinc-200'
                        }`}
                      >
                        12h (2:30 PM)
                      </button>
                    </div>
                  </div>

                  <div className="flex items-center justify-between pt-1">
                    <div>
                      <div className="font-medium text-zinc-100">Show Declined Events</div>
                      <div className="text-zinc-400 text-[11px]">
                        Hide events you declined (&ldquo;No&rdquo;) by default; show only accepted, maybe, and unanswered invites
                      </div>
                    </div>
                    <input
                      type="checkbox"
                      checked={settings.calendarShowDeclined}
                      onChange={(e) => handleChange('calendarShowDeclined', e.target.checked)}
                      className="w-4 h-4 rounded bg-zinc-800 border-zinc-700 text-blue-600 focus:ring-0 cursor-pointer"
                    />
                  </div>
                </div>

                {/* Workspace Tasks in Calendar Section */}
                <div className="space-y-3 pb-4 border-b border-zinc-800/60">
                  <div className="flex items-center justify-between">
                    <div>
                      <div className="font-medium text-zinc-100">Show Tasks in Calendar</div>
                      <div className="text-zinc-400 text-[11px]">
                        Display workspace Markdown tasks with due dates (and overdue tasks on Today) inside the Calendar sidebar
                      </div>
                    </div>
                    <input
                      type="checkbox"
                      checked={settings.calendarShowTasks}
                      onChange={(e) => handleChange('calendarShowTasks', e.target.checked)}
                      className="w-4 h-4 rounded bg-zinc-800 border-zinc-700 text-amber-500 focus:ring-0 cursor-pointer"
                    />
                  </div>
                </div>

                {/* Dated Workspace Notes Section */}
                <div className="space-y-3 pb-4 border-b border-zinc-800/60">
                  <div className="flex items-center justify-between">
                    <div>
                      <div className="font-medium text-zinc-100">Show Dated Notes in Calendar</div>
                      <div className="text-zinc-400 text-[11px]">
                        Display workspace Markdown notes whose filenames start with a date inside the Calendar sidebar
                      </div>
                    </div>
                    <input
                      type="checkbox"
                      checked={settings.calendarShowDatedNotes}
                      onChange={(e) => handleChange('calendarShowDatedNotes', e.target.checked)}
                      className="w-4 h-4 rounded bg-zinc-800 border-zinc-700 text-blue-600 focus:ring-0 cursor-pointer"
                    />
                  </div>

                  {settings.calendarShowDatedNotes && (
                    <div className="space-y-2 pt-0.5">
                      <div className="flex items-center justify-between gap-3">
                        <div>
                          <div className="font-medium text-zinc-100">Note Date Format</div>
                          <div className="text-zinc-400 text-[11px]">
                            Date prefix matched at the beginning of Markdown filenames
                          </div>
                        </div>
                        <div className="relative shrink-0">
                          <select
                            value={
                              isCustomDateFormat
                                ? '__custom__'
                                : settings.calendarNoteDateFormat || DEFAULT_CALENDAR_NOTE_DATE_FORMAT
                            }
                            onChange={(e) => {
                              const val = e.target.value;
                              if (val === '__custom__') {
                                setIsCustomDateFormat(true);
                              } else {
                                setIsCustomDateFormat(false);
                                handleChange('calendarNoteDateFormat', val);
                              }
                            }}
                            className="appearance-none bg-zinc-800 border border-zinc-700 rounded-lg pl-3 pr-8 py-1.5 text-zinc-100 focus:outline-none focus:border-blue-500 text-xs cursor-pointer"
                          >
                            {CALENDAR_NOTE_DATE_PRESETS.map((preset) => (
                              <option key={preset.id} value={preset.id} className="bg-zinc-900">
                                {preset.label}
                              </option>
                            ))}
                            <option value="__custom__" className="bg-zinc-900">
                              Custom pattern...
                            </option>
                          </select>
                          <ChevronDown className="w-3.5 h-3.5 text-zinc-400 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                        </div>
                      </div>

                      {isCustomDateFormat && (
                        <div className="space-y-1">
                          <input
                            type="text"
                            value={settings.calendarNoteDateFormat}
                            onChange={(e) => handleChange('calendarNoteDateFormat', e.target.value)}
                            placeholder="e.g. YYYY-MM-DD or DD.MM.YYYY"
                            className="w-full bg-zinc-800 border border-zinc-700 rounded px-2.5 py-1.5 text-zinc-100 text-xs font-mono focus:outline-none focus:border-blue-500"
                          />
                        </div>
                      )}

                      {(() => {
                        const sample = formatSampleDatePattern(
                          settings.calendarNoteDateFormat || DEFAULT_CALENDAR_NOTE_DATE_FORMAT
                        );
                        if (!sample) {
                          return (
                            <div className="text-[11px] text-amber-300 flex items-center gap-1.5">
                              <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                              <span>Pattern must include YYYY, MM, and DD tokens.</span>
                            </div>
                          );
                        }
                        return (
                          <div className="text-[11px] text-zinc-400">
                            Matches:{' '}
                            <code className="text-zinc-300 font-mono">{sample} - Meeting.md</code>,{' '}
                            <code className="text-zinc-300 font-mono">{sample}_Daily.md</code>,{' '}
                            <code className="text-zinc-300 font-mono">{sample}.md</code>
                          </div>
                        );
                      })()}
                    </div>
                  )}
                </div>

                {/* New Note Creation & Template Section */}
                <div className="space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <div className="font-medium text-zinc-100">Default Target Folder</div>
                      <div className="text-zinc-400 text-[11px]">
                        Relative to workspace root (blank = root)
                      </div>
                      <input
                        type="text"
                        value={settings.calendarNoteFolder}
                        onChange={(e) => handleChange('calendarNoteFolder', e.target.value)}
                        placeholder="e.g. Meetings"
                        className="w-full bg-zinc-800 border border-zinc-700 rounded px-2.5 py-1.5 text-zinc-200 text-xs font-mono focus:outline-none focus:border-blue-500"
                      />
                    </div>

                    <div className="space-y-1">
                      <div className="font-medium text-zinc-100">Filename Pattern</div>
                      <div className="text-zinc-400 text-[11px]">
                        Supports {'{{date}}'}, {'{{title}}'}, {'{{calendar}}'}
                      </div>
                      <input
                        type="text"
                        value={settings.calendarFilenamePattern}
                        onChange={(e) => handleChange('calendarFilenamePattern', e.target.value)}
                        placeholder={DEFAULT_CALENDAR_FILENAME_PATTERN}
                        className="w-full bg-zinc-800 border border-zinc-700 rounded px-2.5 py-1.5 text-zinc-200 text-xs font-mono focus:outline-none focus:border-blue-500"
                      />
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <div>
                        <div className="font-medium text-zinc-100">Event Note Markdown Template</div>
                        <div className="text-zinc-400 text-[11px]">
                          Empty metadata lines and sections are omitted automatically
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleChange('calendarNoteTemplate', DEFAULT_CALENDAR_NOTE_TEMPLATE)}
                        className="flex items-center gap-1 px-2 py-1 rounded text-[11px] text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800 transition-colors"
                        title="Restore default note template"
                      >
                        <RotateCcw className="w-3 h-3" />
                        <span>Reset</span>
                      </button>
                    </div>

                    <textarea
                      value={settings.calendarNoteTemplate}
                      onChange={(e) => handleChange('calendarNoteTemplate', e.target.value)}
                      rows={10}
                      spellCheck={false}
                      className="w-full bg-zinc-950 border border-zinc-700 rounded-lg p-2.5 text-[11px] font-mono text-zinc-200 focus:outline-none focus:border-blue-500 leading-relaxed"
                    />

                    <div className="flex flex-wrap gap-1 pt-0.5">
                      {CALENDAR_TEMPLATE_PLACEHOLDERS.map((item) => (
                        <button
                          key={item.token}
                          type="button"
                          onClick={() => handleAppendTemplateToken(item.token)}
                          title={`${item.description} (click to append)`}
                          className="px-1.5 py-0.5 rounded bg-zinc-800/80 hover:bg-zinc-700 border border-zinc-700/70 text-[10px] font-mono text-sky-300 transition-colors"
                        >
                          {item.token}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            )}

            {activeTab === 'people' && (
              <div className="space-y-4">
                {/* Per-Workspace People Folder */}
                {workspaceKey ? (
                  <div className="space-y-2.5 pb-4 border-b border-zinc-800/60">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-medium text-zinc-100">
                            People Folder for &ldquo;{workspaceDisplayName}&rdquo;
                          </span>
                          <span
                            className={`px-1.5 py-0.5 rounded text-[10px] font-medium border ${
                              resolvedWorkspacePeople.isOverridden
                                ? 'bg-indigo-500/15 text-indigo-300 border-indigo-500/30'
                                : 'bg-zinc-800 text-zinc-400 border-zinc-700'
                            }`}
                          >
                            {resolvedWorkspacePeople.isOverridden ? 'Workspace override' : 'Using default'}
                          </span>
                        </div>
                        <div className="text-zinc-400 text-[11px] mt-0.5">
                          Workspace-relative folder where Markdown person profiles are indexed for this workspace.
                        </div>
                      </div>
                      {resolvedWorkspacePeople.isOverridden && (
                        <button
                          type="button"
                          onClick={handleResetWorkspacePeopleFolder}
                          title="Use global default folder for this workspace"
                          className="inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800 transition-colors shrink-0"
                        >
                          <RotateCcw className="w-3 h-3" />
                          <span>Reset</span>
                        </button>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5">
                      <input
                        type="text"
                        value={settings.peopleFoldersByWorkspace?.[workspaceKey] ?? ''}
                        onChange={(e) => handleSetWorkspacePeopleFolder(e.target.value)}
                        placeholder={`Default: ${normalizePeopleFolder(settings.peopleFolder)}`}
                        className="flex-1 min-w-0 bg-zinc-950 border border-zinc-700 rounded-lg px-2.5 py-1.5 text-xs font-mono text-zinc-200 placeholder:text-zinc-500 focus:outline-none focus:border-indigo-500"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          setIsPeoplePickerOpen((v) => !v);
                          setPeopleFolderFilter('');
                        }}
                        className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-xs font-medium transition-colors shrink-0 ${
                          isPeoplePickerOpen
                            ? 'bg-indigo-600/20 text-indigo-300 border-indigo-500/40'
                            : 'bg-zinc-800 hover:bg-zinc-700 text-zinc-200 border-zinc-700'
                        }`}
                      >
                        <Folder className="w-3.5 h-3.5 text-indigo-400" />
                        <span>Folders</span>
                        <ChevronDown
                          className={`w-3 h-3 transition-transform ${
                            isPeoplePickerOpen ? 'rotate-180' : ''
                          }`}
                        />
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleBrowseWorkspacePeopleFolder()}
                        title="Browse with native folder dialog"
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-200 border border-zinc-700 text-xs font-medium transition-colors shrink-0"
                      >
                        <FolderOpen className="w-3.5 h-3.5 text-blue-400" />
                        <span>Browse...</span>
                      </button>
                    </div>

                    {/* Searchable in-app Workspace Folder Picker */}
                    {isPeoplePickerOpen && (
                      <div className="rounded-lg border border-zinc-700 bg-zinc-950 overflow-hidden">
                        <div className="p-2 border-b border-zinc-800 relative">
                          <input
                            type="text"
                            value={peopleFolderFilter}
                            onChange={(e) => setPeopleFolderFilter(e.target.value)}
                            placeholder="Filter workspace folders..."
                            autoFocus
                            className="w-full bg-zinc-900 border border-zinc-700 rounded pl-7 pr-2 py-1 text-[11px] text-zinc-200 focus:outline-none focus:border-indigo-500"
                          />
                          <Search className="w-3 h-3 text-zinc-500 absolute left-4 top-3.5" />
                        </div>
                        <div className="max-h-40 overflow-y-auto p-1 space-y-0.5">
                          {filteredWorkspaceFolders.length === 0 ? (
                            <div className="px-2.5 py-3 text-center text-[11px] text-zinc-500">
                              {workspaceFolders.length === 0
                                ? 'No subfolders exist in this workspace yet. Type a folder name above.'
                                : 'No matching folders.'}
                            </div>
                          ) : (
                            filteredWorkspaceFolders.map((entry) => {
                              const isCurrent =
                                entry.path.toLowerCase() ===
                                resolvedWorkspacePeople.folder.toLowerCase();
                              return (
                                <button
                                  key={entry.path}
                                  type="button"
                                  onClick={() => {
                                    handleSetWorkspacePeopleFolder(entry.path);
                                    setIsPeoplePickerOpen(false);
                                  }}
                                  className={`w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded text-left text-xs transition-colors ${
                                    isCurrent
                                      ? 'bg-indigo-600/25 text-indigo-200 font-medium'
                                      : 'text-zinc-300 hover:bg-zinc-800'
                                  }`}
                                >
                                  <span className="flex items-center gap-2 min-w-0">
                                    <Folder className="w-3.5 h-3.5 text-indigo-400 shrink-0" />
                                    <span className="font-mono text-[11px] truncate">
                                      {entry.path}
                                    </span>
                                  </span>
                                  <span className="text-[10px] font-mono text-zinc-400 shrink-0">
                                    {entry.mdCount} .md
                                  </span>
                                </button>
                              );
                            })
                          )}
                        </div>
                      </div>
                    )}

                    {peopleBrowseError && (
                      <div className="flex items-start gap-1.5 px-2.5 py-2 rounded-lg bg-amber-500/10 border border-amber-500/30 text-amber-300 text-[11px]">
                        <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                        <span>{peopleBrowseError}</span>
                      </div>
                    )}

                    {/* Live Inspection Preview */}
                    <div className="flex items-center gap-1.5 text-[11px]">
                      {workspacePeopleInspection.exists ? (
                        <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded bg-emerald-500/10 border border-emerald-500/25 text-emerald-300">
                          <CheckCircle2 className="w-3 h-3 shrink-0" />
                          <span>
                            Found <strong>{workspacePeopleInspection.mdCount}</strong> Markdown{' '}
                            {workspacePeopleInspection.mdCount === 1 ? 'file' : 'files'} in{' '}
                            <code className="font-mono">{resolvedWorkspacePeople.folder}/</code>
                          </span>
                        </span>
                      ) : (
                        <span className="text-zinc-500 text-[11px]">
                          Folder <code className="text-zinc-300">{resolvedWorkspacePeople.folder}/</code>{' '}
                          does not exist yet — it will be created automatically when you add your first person.
                        </span>
                      )}
                    </div>

                    <div className="text-[10px] text-zinc-500 leading-relaxed">
                      Changing this path switches which folder is indexed without moving files on disk.
                      Renaming or moving the active People folder in File Explorer updates this path automatically.
                    </div>
                  </div>
                ) : (
                  <div className="p-3 rounded-lg bg-zinc-950/70 border border-zinc-800 text-[11px] text-zinc-400">
                    Open a workspace to configure a per-workspace People folder override.
                  </div>
                )}

                {/* Global Default People Folder */}
                <div className="space-y-2 pb-3 border-b border-zinc-800/60">
                  <div>
                    <div className="font-medium text-zinc-100">Default People Folder</div>
                    <div className="text-zinc-400 text-[11px]">
                      Fallback workspace-relative folder used for any workspace without a custom override
                      (default: <code className="text-zinc-300">People</code>).
                    </div>
                  </div>
                  <input
                    type="text"
                    value={settings.peopleFolder}
                    onChange={(e) => handleChange('peopleFolder', e.target.value)}
                    placeholder="People"
                    className="w-full bg-zinc-950 border border-zinc-700 rounded-lg px-2.5 py-1.5 text-xs font-mono text-zinc-200 focus:outline-none focus:border-indigo-500"
                  />
                </div>

                <div className="space-y-2">
                  <div>
                    <div className="font-medium text-zinc-100">Click Behavior on @ Person Pills</div>
                    <div className="text-zinc-400 text-[11px]">
                      Choose what happens when you click a <code>[@Name]</code> pill in WYSIWYG mode. Hold{' '}
                      <code>Ctrl</code> (or <code>Cmd</code>) while clicking to trigger the alternate action.
                    </div>
                  </div>
                  <select
                    value={settings.personClickBehavior}
                    onChange={(e) =>
                      handleChange('personClickBehavior', e.target.value as PersonClickBehavior)
                    }
                    className="w-full bg-zinc-950 border border-zinc-700 rounded-lg px-2.5 py-1.5 text-xs text-zinc-200 focus:outline-none focus:border-indigo-500"
                  >
                    <option value="sidebar">
                      Open in People Sidebar (Ctrl+Click opens person note)
                    </option>
                    <option value="note">
                      Open Person Note directly (Ctrl+Click opens People Sidebar)
                    </option>
                  </select>
                </div>
              </div>
            )}

            {activeTab === 'tasks' && (
              <div className="space-y-4">
                {/* Per-Workspace Excluded Folders */}
                {workspaceKey ? (
                  <div className="space-y-2.5 pb-4 border-b border-zinc-800/60">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-medium text-zinc-100">
                            Excluded Folders for &ldquo;{workspaceDisplayName}&rdquo;
                          </span>
                          <span
                            className={`px-1.5 py-0.5 rounded text-[10px] font-medium border ${
                              resolvedWorkspaceExcluded.isOverridden
                                ? 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                                : 'bg-zinc-800 text-zinc-400 border-zinc-700'
                            }`}
                          >
                            {resolvedWorkspaceExcluded.isOverridden ? 'Workspace override' : 'Using default'}
                          </span>
                        </div>
                        <div className="text-zinc-400 text-[11px] mt-0.5">
                          Tasks inside these folders (such as Templates or Archive) are skipped by the Tasks sidebar.
                        </div>
                      </div>
                      {resolvedWorkspaceExcluded.isOverridden && (
                        <button
                          type="button"
                          onClick={handleResetWorkspaceExcludedFolders}
                          title="Revert to global default excluded folders"
                          className="inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800 transition-colors shrink-0"
                        >
                          <RotateCcw className="w-3 h-3" />
                          <span>Reset</span>
                        </button>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5">
                      <input
                        type="text"
                        value={workspaceExcludeInput}
                        onChange={(e) => setWorkspaceExcludeInput(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            handleAddWorkspaceExcludedFolder(workspaceExcludeInput);
                          }
                        }}
                        placeholder="e.g. Templates or Archive/2025"
                        className="flex-1 min-w-0 bg-zinc-950 border border-zinc-700 rounded-lg px-2.5 py-1.5 text-xs font-mono text-zinc-200 placeholder:text-zinc-500 focus:outline-none focus:border-amber-500"
                      />
                      <button
                        type="button"
                        onClick={() => handleAddWorkspaceExcludedFolder(workspaceExcludeInput)}
                        disabled={!workspaceExcludeInput.trim()}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 border border-amber-500/30 text-xs font-medium transition-colors disabled:opacity-40 shrink-0"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Exclude</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setIsTasksPickerOpen((v) => !v);
                          setTasksFolderFilter('');
                        }}
                        className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-xs font-medium transition-colors shrink-0 ${
                          isTasksPickerOpen
                            ? 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                            : 'bg-zinc-800 hover:bg-zinc-700 text-zinc-200 border-zinc-700'
                        }`}
                      >
                        <Folder className="w-3.5 h-3.5 text-amber-400" />
                        <span>Folders</span>
                        <ChevronDown
                          className={`w-3 h-3 transition-transform ${
                            isTasksPickerOpen ? 'rotate-180' : ''
                          }`}
                        />
                      </button>
                    </div>

                    {isTasksPickerOpen && (
                      <div className="rounded-lg border border-zinc-700 bg-zinc-950 overflow-hidden">
                        <div className="p-2 border-b border-zinc-800 relative">
                          <input
                            type="text"
                            value={tasksFolderFilter}
                            onChange={(e) => setTasksFolderFilter(e.target.value)}
                            placeholder="Filter workspace folders..."
                            autoFocus
                            className="w-full bg-zinc-900 border border-zinc-700 rounded pl-7 pr-2 py-1 text-[11px] text-zinc-200 focus:outline-none focus:border-amber-500"
                          />
                          <Search className="w-3 h-3 text-zinc-500 absolute left-4 top-3.5" />
                        </div>
                        <div className="max-h-40 overflow-y-auto p-1 space-y-0.5">
                          {filteredTasksWorkspaceFolders.length === 0 ? (
                            <div className="px-2.5 py-3 text-center text-[11px] text-zinc-500">
                              {workspaceFolders.length === 0
                                ? 'No subfolders exist in this workspace yet.'
                                : 'No matching folders.'}
                            </div>
                          ) : (
                            filteredTasksWorkspaceFolders.map((entry) => {
                              const alreadyExcluded = resolvedWorkspaceExcluded.folders.some(
                                (f) => f.toLowerCase() === entry.path.toLowerCase()
                              );
                              return (
                                <button
                                  key={entry.path}
                                  type="button"
                                  onClick={() => {
                                    if (alreadyExcluded) {
                                      handleRemoveWorkspaceExcludedFolder(entry.path);
                                    } else {
                                      handleAddWorkspaceExcludedFolder(entry.path);
                                    }
                                  }}
                                  className={`w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded text-left text-xs transition-colors ${
                                    alreadyExcluded
                                      ? 'bg-amber-500/20 text-amber-200 font-medium'
                                      : 'text-zinc-300 hover:bg-zinc-800'
                                  }`}
                                >
                                  <span className="flex items-center gap-2 min-w-0">
                                    <Folder className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                                    <span className="font-mono text-[11px] truncate">
                                      {entry.path}
                                    </span>
                                  </span>
                                  <span className="text-[10px] font-mono text-zinc-400 shrink-0">
                                    {alreadyExcluded ? 'Excluded ✓' : `${entry.mdCount} .md`}
                                  </span>
                                </button>
                              );
                            })
                          )}
                        </div>
                      </div>
                    )}

                    {resolvedWorkspaceExcluded.folders.length > 0 ? (
                      <div className="flex flex-wrap gap-1.5 pt-0.5">
                        {resolvedWorkspaceExcluded.folders.map((folder) => (
                          <span
                            key={folder}
                            className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-zinc-800 border border-zinc-700 text-zinc-200 text-[11px] font-mono"
                          >
                            <Folder className="w-3 h-3 text-amber-400" />
                            <span>{folder}/</span>
                            <button
                              type="button"
                              onClick={() => handleRemoveWorkspaceExcludedFolder(folder)}
                              title={`Stop excluding ${folder}`}
                              className="text-zinc-400 hover:text-rose-300 transition-colors"
                            >
                              <X className="w-3 h-3" />
                            </button>
                          </span>
                        ))}
                      </div>
                    ) : (
                      <div className="text-[11px] text-zinc-500">
                        No folders excluded — all Markdown notes in this workspace are indexed.
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="p-3 rounded-lg bg-zinc-950/70 border border-zinc-800 text-[11px] text-zinc-400">
                    Open a workspace to configure workspace-specific excluded folders.
                  </div>
                )}

                {/* Global Default Excluded Folders */}
                <div className="space-y-2 pb-4 border-b border-zinc-800/60">
                  <div>
                    <div className="font-medium text-zinc-100">Default Excluded Folders</div>
                    <div className="text-zinc-400 text-[11px]">
                      Fallback excluded folder paths applied to any workspace without a custom override.
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <input
                      type="text"
                      value={defaultExcludeInput}
                      onChange={(e) => setDefaultExcludeInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleAddDefaultExcludedFolder(defaultExcludeInput);
                        }
                      }}
                      placeholder="e.g. Templates"
                      className="flex-1 min-w-0 bg-zinc-950 border border-zinc-700 rounded-lg px-2.5 py-1.5 text-xs font-mono text-zinc-200 placeholder:text-zinc-500 focus:outline-none focus:border-amber-500"
                    />
                    <button
                      type="button"
                      onClick={() => handleAddDefaultExcludedFolder(defaultExcludeInput)}
                      disabled={!defaultExcludeInput.trim()}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-200 border border-zinc-700 text-xs font-medium transition-colors disabled:opacity-40 shrink-0"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Add</span>
                    </button>
                  </div>
                  {(settings.tasksExcludedFolders || []).length > 0 && (
                    <div className="flex flex-wrap gap-1.5 pt-0.5">
                      {(settings.tasksExcludedFolders || []).map((folder) => (
                        <span
                          key={`default-${folder}`}
                          className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-zinc-800/80 border border-zinc-700 text-zinc-300 text-[11px] font-mono"
                        >
                          <span>{folder}/</span>
                          <button
                            type="button"
                            onClick={() => handleRemoveDefaultExcludedFolder(folder)}
                            className="text-zinc-400 hover:text-rose-300 transition-colors"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                {/* Default Due Date Format */}
                <div className="space-y-2 pb-4 border-b border-zinc-800/60">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <div className="font-medium text-zinc-100">Default Due Date Format</div>
                      <div className="text-zinc-400 text-[11px]">
                        Syntax appended when adding a due date to an undated task. Editing an existing due date always preserves its current syntax.
                      </div>
                    </div>
                    <div className="relative shrink-0">
                      <select
                        value={settings.tasksDueDateFormat}
                        onChange={(e) =>
                          handleChange(
                            'tasksDueDateFormat',
                            normalizeTaskDueDateFormat(e.target.value)
                          )
                        }
                        className="appearance-none bg-zinc-800 border border-zinc-700 rounded-lg pl-3 pr-8 py-1.5 text-zinc-100 focus:outline-none focus:border-amber-500 text-xs cursor-pointer"
                      >
                        {TASK_DUE_DATE_FORMAT_OPTIONS.map((opt) => (
                          <option key={opt.id} value={opt.id} className="bg-zinc-900">
                            {opt.label}
                          </option>
                        ))}
                      </select>
                      <ChevronDown className="w-3.5 h-3.5 text-zinc-400 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    </div>
                  </div>
                </div>

                {/* Inline Syntax Reference */}
                <div className="rounded-lg bg-zinc-950/70 border border-zinc-800 p-3 space-y-1.5">
                  <div className="font-medium text-zinc-200 text-[11px]">Supported Inline Task Syntax</div>
                  <div className="grid grid-cols-1 gap-1 text-[11px] text-zinc-400">
                    <div>
                      <span className="text-zinc-300 font-medium">Due dates:</span>{' '}
                      <code className="text-amber-300">📅 2026-12-20</code>,{' '}
                      <code className="text-amber-300">due:2026-12-20</code>,{' '}
                      <code className="text-amber-300">@due(2026-12-20)</code>, or{' '}
                      <code className="text-amber-300">[due:: 2026-12-20]</code>
                    </div>
                    <div>
                      <span className="text-zinc-300 font-medium">Priorities:</span>{' '}
                      <code className="text-rose-300">🔺 / p0 / !highest</code>,{' '}
                      <code className="text-orange-300">⏫ / p1 / !high</code>,{' '}
                      <code className="text-amber-300">🔼 / p2 / !med</code>,{' '}
                      <code className="text-sky-300">🔽 / p3 / !low</code>
                    </div>
                    <div>
                      <span className="text-zinc-300 font-medium">Tags &amp; People:</span>{' '}
                      <code className="text-indigo-300">#tag</code>,{' '}
                      <code className="text-indigo-300">#project/sub</code>, and{' '}
                      <code className="text-indigo-300">@Person</code> links
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between px-5 py-3 border-t border-zinc-800 bg-zinc-950/60">
          <div className="flex items-center gap-1.5 text-[11px] text-emerald-400 h-4">
            {savedNotice && (
              <>
                <Check className="w-3.5 h-3.5" />
                <span>Changes saved automatically</span>
              </>
            )}
          </div>
          <button
            onClick={onClose}
            className="px-4 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-medium transition-colors"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
