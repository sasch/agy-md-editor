import React, { useMemo, useState } from 'react';
import {
  Bookmark,
  BookmarkPlus,
  ChevronDown,
  ChevronRight,
  Edit3,
  FileCode,
  FileText,
  Folder,
  FolderOpen,
  FolderPlus,
  FolderSearch,
  Image,
  Layers,
  PenTool,
  Pin,
  PinOff,
  Plus,
  Search,
  Trash2,
  Workflow,
  X,
} from 'lucide-react';
import { FileNode } from '../../types/workspace';
import { BookmarkGroup, BookmarkItem, BookmarksData, PinnedNote } from '../../types/bookmarks';
import {
  BOOKMARK_GROUP_COLORS,
  collectOpenableGroupNotePaths,
  isPathPinned,
} from '../../utils/bookmarksUtils';
import { isExcalidrawFile, isMermaidFile } from '../../utils/diagramFiles';
import { isPathInTree } from '../../utils/fileTreeUtils';
import { ContextMenu, ContextMenuItem } from '../Common/ContextMenu';

interface BookmarksSidebarProps {
  workspaceRoot?: string;
  root: FileNode | null;
  bookmarks: BookmarksData;
  activeFilePath?: string;
  canAddActiveNote?: boolean;
  onSetupWorkspace?: () => void;
  onOpenFile: (path: string) => void;
  onRevealInExplorer: (path: string) => void;
  onRevealFolderInExplorer: (path: string) => void;
  onRevealInFileManager: (path: string) => void;
  onTogglePinNote: (path: string) => void;
  onUpdatePinnedLabel: (path: string, label: string) => void;
  onReorderPinned: (fromIndex: number, toIndex: number) => void;
  onCreateGroup: (name: string, color: string) => void;
  onUpdateGroup: (groupId: string, patch: { name?: string; color?: string }) => void;
  onDeleteGroup: (groupId: string) => void;
  onReorderGroups: (fromIndex: number, toIndex: number) => void;
  onAddActiveNoteToGroup: (groupId: string) => void;
  onRemoveItemFromGroup: (groupId: string, path: string) => void;
  onUpdateItemLabel: (groupId: string, path: string, label: string) => void;
  onReorderGroupItems: (groupId: string, fromIndex: number, toIndex: number) => void;
  onMoveItemBetweenGroups: (
    fromGroupId: string,
    toGroupId: string,
    path: string,
    targetIndex?: number
  ) => void;
  onOpenAllInGroup: (group: BookmarkGroup) => void;
  onOpenBookmarkModal: (target: { path: string; isDir: boolean }) => void;
  onMissingClick: (path: string) => void;
}

interface PersistedUiState {
  pinnedCollapsed: boolean;
  groupsSectionCollapsed: boolean;
  collapsedGroupIds: string[];
}

type DragPayload =
  | { kind: 'pinned'; path: string; fromIndex: number }
  | { kind: 'group'; groupId: string; fromIndex: number }
  | { kind: 'item'; fromGroupId: string; path: string; fromIndex: number };

const DEFAULT_UI_STATE: PersistedUiState = {
  pinnedCollapsed: false,
  groupsSectionCollapsed: false,
  collapsedGroupIds: [],
};

function loadUiState(workspaceRoot?: string): PersistedUiState {
  if (!workspaceRoot) return DEFAULT_UI_STATE;
  try {
    const raw = localStorage.getItem(`agy_bookmarks_ui_${workspaceRoot}`);
    if (!raw) return DEFAULT_UI_STATE;
    const parsed = JSON.parse(raw);
    return {
      pinnedCollapsed: Boolean(parsed?.pinnedCollapsed),
      groupsSectionCollapsed: Boolean(parsed?.groupsSectionCollapsed),
      collapsedGroupIds: Array.isArray(parsed?.collapsedGroupIds)
        ? parsed.collapsedGroupIds
        : [],
    };
  } catch {
    return DEFAULT_UI_STATE;
  }
}

function saveUiState(workspaceRoot: string | undefined, state: PersistedUiState) {
  if (!workspaceRoot) return;
  try {
    localStorage.setItem(`agy_bookmarks_ui_${workspaceRoot}`, JSON.stringify(state));
  } catch {
    // ignore storage errors
  }
}

function getFileIcon(name: string, muted = false) {
  const cls = muted ? 'w-3.5 h-3.5 text-zinc-500 shrink-0' : 'w-3.5 h-3.5 shrink-0';
  if (isExcalidrawFile(name)) return <PenTool className={muted ? cls : `${cls} text-indigo-400`} />;
  if (isMermaidFile(name)) return <Workflow className={muted ? cls : `${cls} text-purple-400`} />;
  const ext = name.split('.').pop()?.toLowerCase();
  if (ext === 'md' || ext === 'markdown') {
    return <FileText className={muted ? cls : `${cls} text-blue-400`} />;
  }
  if (['png', 'jpg', 'jpeg', 'gif', 'svg', 'webp'].includes(ext || '')) {
    return <Image className={muted ? cls : `${cls} text-emerald-400`} />;
  }
  return <FileCode className={muted ? cls : `${cls} text-zinc-400`} />;
}

function getBaseName(relPath: string): string {
  return relPath.split('/').pop() || relPath;
}

export const BookmarksSidebar: React.FC<BookmarksSidebarProps> = ({
  workspaceRoot,
  root,
  bookmarks,
  activeFilePath,
  canAddActiveNote = false,
  onSetupWorkspace,
  onOpenFile,
  onRevealInExplorer,
  onRevealFolderInExplorer,
  onRevealInFileManager,
  onTogglePinNote,
  onUpdatePinnedLabel,
  onReorderPinned,
  onCreateGroup,
  onUpdateGroup,
  onDeleteGroup,
  onReorderGroups,
  onAddActiveNoteToGroup,
  onRemoveItemFromGroup,
  onUpdateItemLabel,
  onReorderGroupItems,
  onMoveItemBetweenGroups,
  onOpenAllInGroup,
  onOpenBookmarkModal,
  onMissingClick,
}) => {
  const [filterQuery, setFilterQuery] = useState('');
  const [uiState, setUiState] = useState<PersistedUiState>(() => loadUiState(workspaceRoot));
  const [isCreatingGroup, setIsCreatingGroup] = useState(false);
  const [newGroupName, setNewGroupName] = useState('');
  const [newGroupColor, setNewGroupColor] = useState<string>(BOOKMARK_GROUP_COLORS[0]);
  const [editingGroupId, setEditingGroupId] = useState<string | null>(null);
  const [editGroupName, setEditGroupName] = useState('');
  const [editGroupColor, setEditGroupColor] = useState<string>(BOOKMARK_GROUP_COLORS[0]);
  const [editingLabelKey, setEditingLabelKey] = useState<string | null>(null);
  const [editLabelValue, setEditLabelValue] = useState('');
  const [dragPayload, setDragPayload] = useState<DragPayload | null>(null);
  const [dropTargetKey, setDropTargetKey] = useState<string | null>(null);
  const [contextMenu, setContextMenu] = useState<{
    x: number;
    y: number;
    items: (ContextMenuItem | 'separator')[];
  } | null>(null);

  const updateUi = (updater: (prev: PersistedUiState) => PersistedUiState) => {
    setUiState((prev) => {
      const next = updater(prev);
      saveUiState(workspaceRoot, next);
      return next;
    });
  };

  const query = filterQuery.trim().toLowerCase();
  const isFiltering = query.length > 0;

  const filteredPinned = useMemo(() => {
    if (!query) return bookmarks.pinned;
    return bookmarks.pinned.filter((entry) => {
      const base = getBaseName(entry.path).toLowerCase();
      return (
        base.includes(query) ||
        entry.path.toLowerCase().includes(query) ||
        (entry.label || '').toLowerCase().includes(query)
      );
    });
  }, [bookmarks.pinned, query]);

  const filteredGroups = useMemo(() => {
    if (!query) return bookmarks.groups;
    return bookmarks.groups
      .map((group) => {
        const nameMatch = group.name.toLowerCase().includes(query);
        if (nameMatch) return group;
        const matchingItems = group.items.filter((item) => {
          const base = getBaseName(item.path).toLowerCase();
          return (
            base.includes(query) ||
            item.path.toLowerCase().includes(query) ||
            (item.label || '').toLowerCase().includes(query)
          );
        });
        if (matchingItems.length === 0) return null;
        return { ...group, items: matchingItems };
      })
      .filter((g): g is BookmarkGroup => g !== null);
  }, [bookmarks.groups, query]);

  const duplicatePinnedNames = useMemo(() => {
    const counts = new Map<string, number>();
    for (const entry of bookmarks.pinned) {
      const base = getBaseName(entry.path);
      counts.set(base, (counts.get(base) || 0) + 1);
    }
    const dups = new Set<string>();
    for (const [name, count] of counts.entries()) {
      if (count > 1) dups.add(name);
    }
    return dups;
  }, [bookmarks.pinned]);

  if (!workspaceRoot) {
    return (
      <div className="flex flex-col h-full bg-workspace-bg border-r border-workspace-border select-none">
        <div className="flex items-center justify-between px-3 py-2 border-b border-workspace-border shrink-0">
          <span className="text-xs font-semibold tracking-wider uppercase text-workspace-muted">
            Bookmarks
          </span>
        </div>
        <div className="flex-1 flex flex-col items-center justify-center text-center p-5 gap-3">
          <Bookmark className="w-8 h-8 text-zinc-600 stroke-[1.4]" />
          <div className="space-y-1">
            <div className="text-xs font-medium text-zinc-300">No Workspace Open</div>
            <p className="text-[11px] text-zinc-500 leading-relaxed">
              Open a workspace to pin notes and organize bookmark groups.
            </p>
          </div>
          {onSetupWorkspace && (
            <button
              type="button"
              onClick={onSetupWorkspace}
              className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-medium transition-colors cursor-pointer"
            >
              Set Up Workspace
            </button>
          )}
        </div>
      </div>
    );
  }

  const handleSubmitNewGroup = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newGroupName.trim();
    if (!trimmed) return;
    onCreateGroup(trimmed, newGroupColor);
    setNewGroupName('');
    setNewGroupColor(
      BOOKMARK_GROUP_COLORS[(bookmarks.groups.length + 1) % BOOKMARK_GROUP_COLORS.length]
    );
    setIsCreatingGroup(false);
    if (uiState.groupsSectionCollapsed) {
      updateUi((prev) => ({ ...prev, groupsSectionCollapsed: false }));
    }
  };

  const startEditGroup = (group: BookmarkGroup) => {
    setEditingGroupId(group.id);
    setEditGroupName(group.name);
    setEditGroupColor(group.color || BOOKMARK_GROUP_COLORS[0]);
  };

  const commitEditGroup = (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!editingGroupId) return;
    const trimmed = editGroupName.trim();
    if (trimmed) {
      onUpdateGroup(editingGroupId, { name: trimmed, color: editGroupColor });
    }
    setEditingGroupId(null);
  };

  const openPinnedContextMenu = (e: React.MouseEvent, entry: PinnedNote) => {
    e.preventDefault();
    e.stopPropagation();
    const exists = isPathInTree(root, entry.path);
    const items: (ContextMenuItem | 'separator')[] = [
      {
        label: 'Open',
        icon: <FileText className="w-3.5 h-3.5 text-blue-400" />,
        disabled: !exists,
        onClick: () => onOpenFile(entry.path),
      },
      {
        label: 'Reveal in Explorer',
        icon: <FolderSearch className="w-3.5 h-3.5 text-blue-400" />,
        disabled: !exists,
        onClick: () => onRevealInExplorer(entry.path),
      },
      {
        label: 'Reveal in File Manager',
        icon: <FolderOpen className="w-3.5 h-3.5 text-amber-400" />,
        disabled: !exists,
        onClick: () => onRevealInFileManager(entry.path),
      },
      'separator',
      {
        label: 'Bookmark to Group...',
        icon: <BookmarkPlus className="w-3.5 h-3.5 text-blue-400" />,
        disabled: !exists,
        onClick: () => onOpenBookmarkModal({ path: entry.path, isDir: false }),
      },
      {
        label: 'Edit Label',
        icon: <Edit3 className="w-3.5 h-3.5 text-zinc-300" />,
        onClick: () => {
          setEditingLabelKey(`pin:${entry.path}`);
          setEditLabelValue(entry.label || '');
        },
      },
      'separator',
      {
        label: 'Unpin',
        icon: <PinOff className="w-3.5 h-3.5 text-amber-400" />,
        onClick: () => onTogglePinNote(entry.path),
      },
    ];
    setContextMenu({ x: e.clientX, y: e.clientY, items });
  };

  const openGroupContextMenu = (e: React.MouseEvent, group: BookmarkGroup) => {
    e.preventDefault();
    e.stopPropagation();
    const openableCount = collectOpenableGroupNotePaths(group, root).length;
    const items: (ContextMenuItem | 'separator')[] = [
      {
        label: 'Open All Notes',
        icon: <Layers className="w-3.5 h-3.5 text-blue-400" />,
        disabled: openableCount === 0,
        onClick: () => onOpenAllInGroup(group),
      },
      {
        label: 'Add Active Note',
        icon: <Plus className="w-3.5 h-3.5 text-emerald-400" />,
        disabled: !canAddActiveNote,
        onClick: () => onAddActiveNoteToGroup(group.id),
      },
      'separator',
      {
        label: 'Rename / Change Color',
        icon: <Edit3 className="w-3.5 h-3.5 text-zinc-300" />,
        onClick: () => startEditGroup(group),
      },
      {
        label: 'Delete Group',
        icon: <Trash2 className="w-3.5 h-3.5 text-red-400" />,
        danger: true,
        onClick: () => {
          if (confirm(`Delete bookmark group "${group.name}"? Notes themselves will not be deleted.`)) {
            onDeleteGroup(group.id);
          }
        },
      },
    ];
    setContextMenu({ x: e.clientX, y: e.clientY, items });
  };

  const openItemContextMenu = (
    e: React.MouseEvent,
    group: BookmarkGroup,
    item: BookmarkItem
  ) => {
    e.preventDefault();
    e.stopPropagation();
    const exists = isPathInTree(root, item.path);
    const pinned = !item.isDir && isPathPinned(bookmarks, item.path);
    const items: (ContextMenuItem | 'separator')[] = [
      {
        label: item.isDir ? 'Reveal Folder in Explorer' : 'Open',
        icon: item.isDir ? (
          <Folder className="w-3.5 h-3.5 text-amber-400" />
        ) : (
          <FileText className="w-3.5 h-3.5 text-blue-400" />
        ),
        disabled: !exists,
        onClick: () =>
          item.isDir ? onRevealFolderInExplorer(item.path) : onOpenFile(item.path),
      },
      {
        label: 'Reveal in Explorer',
        icon: <FolderSearch className="w-3.5 h-3.5 text-blue-400" />,
        disabled: !exists,
        onClick: () =>
          item.isDir ? onRevealFolderInExplorer(item.path) : onRevealInExplorer(item.path),
      },
      {
        label: 'Reveal in File Manager',
        icon: <FolderOpen className="w-3.5 h-3.5 text-amber-400" />,
        disabled: !exists,
        onClick: () => onRevealInFileManager(item.path),
      },
      'separator',
      ...(!item.isDir
        ? [
            {
              label: pinned ? 'Unpin Note' : 'Pin Note',
              icon: <Pin className="w-3.5 h-3.5 text-amber-400" />,
              disabled: !exists,
              onClick: () => onTogglePinNote(item.path),
            },
          ]
        : []),
      {
        label: 'Edit Label',
        icon: <Edit3 className="w-3.5 h-3.5 text-zinc-300" />,
        onClick: () => {
          setEditingLabelKey(`item:${group.id}:${item.path}`);
          setEditLabelValue(item.label || '');
        },
      },
      'separator',
      {
        label: 'Remove from Group',
        icon: <X className="w-3.5 h-3.5 text-red-400" />,
        danger: true,
        onClick: () => onRemoveItemFromGroup(group.id, item.path),
      },
    ];
    setContextMenu({ x: e.clientX, y: e.clientY, items });
  };

  const toggleGroupCollapsed = (groupId: string) => {
    updateUi((prev) => {
      const exists = prev.collapsedGroupIds.includes(groupId);
      return {
        ...prev,
        collapsedGroupIds: exists
          ? prev.collapsedGroupIds.filter((id) => id !== groupId)
          : [...prev.collapsedGroupIds, groupId],
      };
    });
  };

  const clearDrag = () => {
    setDragPayload(null);
    setDropTargetKey(null);
  };

  return (
    <div className="flex flex-col h-full bg-workspace-bg border-r border-workspace-border select-none">
      {/* Header */}
      <div className="flex items-center justify-between px-3 py-2 border-b border-workspace-border shrink-0">
        <span className="text-xs font-semibold tracking-wider uppercase text-workspace-muted">
          Bookmarks
        </span>
        <button
          type="button"
          onClick={() => {
            setIsCreatingGroup((prev) => !prev);
            setNewGroupColor(
              BOOKMARK_GROUP_COLORS[bookmarks.groups.length % BOOKMARK_GROUP_COLORS.length]
            );
          }}
          title="New Bookmark Group"
          className={`p-1 rounded transition-colors ${
            isCreatingGroup
              ? 'bg-workspace-surface text-blue-400'
              : 'hover:bg-workspace-surface text-workspace-muted hover:text-workspace-text'
          }`}
        >
          <FolderPlus className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Inline Filter */}
      <div className="px-2 py-1.5 border-b border-workspace-border shrink-0">
        <div className="relative flex items-center">
          <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-2 pointer-events-none" />
          <input
            type="text"
            value={filterQuery}
            onChange={(e) => setFilterQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape' && filterQuery) {
                e.preventDefault();
                e.stopPropagation();
                setFilterQuery('');
              }
            }}
            placeholder="Filter pins & bookmarks..."
            className="w-full bg-workspace-surface/70 border border-workspace-border rounded pl-7 pr-6 py-1 text-xs text-workspace-text placeholder:text-zinc-500 focus:outline-none focus:border-blue-500/70 transition-colors"
          />
          {filterQuery && (
            <button
              type="button"
              onClick={() => setFilterQuery('')}
              title="Clear filter (Esc)"
              className="absolute right-1.5 text-zinc-500 hover:text-zinc-200 p-0.5 rounded"
            >
              <X className="w-3 h-3" />
            </button>
          )}
        </div>
      </div>

      {/* Scrollable Content */}
      <div className="flex-1 overflow-y-auto">
        {/* Pinned Notes Section */}
        <div className="border-b border-workspace-border">
          <button
            type="button"
            onClick={() =>
              updateUi((prev) => ({ ...prev, pinnedCollapsed: !prev.pinnedCollapsed }))
            }
            className="w-full flex items-center justify-between px-2.5 py-2 text-[11px] font-semibold tracking-wider uppercase text-workspace-muted hover:text-workspace-text transition-colors"
          >
            <span className="flex items-center gap-1.5 min-w-0">
              {uiState.pinnedCollapsed && !isFiltering ? (
                <ChevronRight className="w-3 h-3 shrink-0 text-zinc-500" />
              ) : (
                <ChevronDown className="w-3 h-3 shrink-0 text-zinc-500" />
              )}
              <Pin className="w-3 h-3 shrink-0 text-amber-400" />
              <span className="truncate">Pinned</span>
            </span>
            <span className="text-[10px] font-mono text-zinc-500 font-normal">
              {bookmarks.pinned.length}
            </span>
          </button>

          {(!uiState.pinnedCollapsed || isFiltering) && (
            <div className="px-1.5 pb-2 space-y-0.5">
              {filteredPinned.length > 0 ? (
                filteredPinned.map((entry) => {
                  const baseName = getBaseName(entry.path);
                  const exists = isPathInTree(root, entry.path);
                  const isSelected = activeFilePath === entry.path;
                  const rowKey = `pin:${entry.path}`;
                  const isEditing = editingLabelKey === rowKey;
                  const parentDir = entry.path.includes('/')
                    ? entry.path.slice(0, entry.path.lastIndexOf('/'))
                    : '';
                  const secondaryHint = entry.label
                    ? baseName
                    : duplicatePinnedNames.has(baseName)
                    ? parentDir
                    : '';
                  const realIndex = bookmarks.pinned.findIndex((p) => p.path === entry.path);

                  if (isEditing) {
                    return (
                      <form
                        key={entry.path}
                        onSubmit={(e) => {
                          e.preventDefault();
                          onUpdatePinnedLabel(entry.path, editLabelValue);
                          setEditingLabelKey(null);
                        }}
                        className="flex items-center gap-1 px-2 py-1"
                      >
                        <input
                          type="text"
                          autoFocus
                          value={editLabelValue}
                          onChange={(e) => setEditLabelValue(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Escape') {
                              e.preventDefault();
                              setEditingLabelKey(null);
                            }
                          }}
                          onBlur={() => {
                            onUpdatePinnedLabel(entry.path, editLabelValue);
                            setEditingLabelKey(null);
                          }}
                          placeholder={baseName}
                          className="flex-1 min-w-0 bg-zinc-900 border border-blue-500 rounded px-1.5 py-0.5 text-xs text-workspace-text focus:outline-none"
                        />
                      </form>
                    );
                  }

                  return (
                    <div
                      key={entry.path}
                      draggable={!isFiltering}
                      onDragStart={(e) => {
                        setDragPayload({ kind: 'pinned', path: entry.path, fromIndex: realIndex });
                        e.dataTransfer.setData('text/plain', entry.path);
                        e.dataTransfer.effectAllowed = 'move';
                      }}
                      onDragOver={(e) => {
                        if (dragPayload?.kind !== 'pinned' || dragPayload.path === entry.path) {
                          return;
                        }
                        e.preventDefault();
                        e.dataTransfer.dropEffect = 'move';
                        setDropTargetKey(rowKey);
                      }}
                      onDrop={(e) => {
                        e.preventDefault();
                        if (dragPayload?.kind === 'pinned' && realIndex >= 0) {
                          onReorderPinned(dragPayload.fromIndex, realIndex);
                        }
                        clearDrag();
                      }}
                      onDragEnd={clearDrag}
                      onClick={() => (exists ? onOpenFile(entry.path) : onMissingClick(entry.path))}
                      onContextMenu={(e) => openPinnedContextMenu(e, entry)}
                      title={exists ? entry.path : `${entry.path} (missing)`}
                      className={`group flex items-center gap-1.5 px-2 py-1 rounded text-xs cursor-pointer transition-colors ${
                        dropTargetKey === rowKey
                          ? 'ring-1 ring-blue-400/70 bg-blue-500/15'
                          : isSelected
                          ? 'bg-workspace-accent/20 text-blue-400 font-medium'
                          : exists
                          ? 'text-workspace-muted hover:text-workspace-text hover:bg-workspace-surface'
                          : 'text-zinc-500 opacity-70 hover:opacity-100 hover:bg-workspace-surface/60'
                      }`}
                    >
                      {getFileIcon(baseName, !exists)}
                      <div className="flex items-baseline gap-1.5 min-w-0 flex-1">
                        <span className="truncate">{entry.label || baseName}</span>
                        {secondaryHint && (
                          <span className="truncate text-[10px] text-zinc-500 font-normal">
                            {secondaryHint}
                          </span>
                        )}
                      </div>
                      {!exists && (
                        <span className="px-1 py-0.2 rounded bg-amber-500/15 border border-amber-500/30 text-[9px] text-amber-300 shrink-0">
                          Missing
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onTogglePinNote(entry.path);
                        }}
                        title={exists ? 'Unpin note' : 'Remove missing pin'}
                        className="opacity-0 group-hover:opacity-100 p-0.5 rounded hover:bg-workspace-border text-zinc-500 hover:text-zinc-200 transition-opacity shrink-0"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </div>
                  );
                })
              ) : (
                <div className="px-2.5 py-2 text-[11px] text-zinc-500">
                  {isFiltering
                    ? 'No matching pinned notes.'
                    : 'Pin a note with Shift+Alt+P or right-click any file.'}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Bookmark Groups Section */}
        <div className="pb-4">
          <div className="flex items-center justify-between px-2.5 py-2">
            <button
              type="button"
              onClick={() =>
                updateUi((prev) => ({
                  ...prev,
                  groupsSectionCollapsed: !prev.groupsSectionCollapsed,
                }))
              }
              className="flex items-center gap-1.5 text-[11px] font-semibold tracking-wider uppercase text-workspace-muted hover:text-workspace-text transition-colors min-w-0"
            >
              {uiState.groupsSectionCollapsed && !isFiltering ? (
                <ChevronRight className="w-3 h-3 shrink-0 text-zinc-500" />
              ) : (
                <ChevronDown className="w-3 h-3 shrink-0 text-zinc-500" />
              )}
              <Bookmark className="w-3 h-3 shrink-0 text-blue-400" />
              <span className="truncate">Groups</span>
              <span className="text-[10px] font-mono text-zinc-500 font-normal">
                {bookmarks.groups.length}
              </span>
            </button>
          </div>

          {/* Inline New Group Form */}
          {isCreatingGroup && (
            <form
              onSubmit={handleSubmitNewGroup}
              className="mx-2 mb-2 p-2 rounded-lg bg-zinc-900/80 border border-workspace-border space-y-2"
            >
              <input
                type="text"
                autoFocus
                value={newGroupName}
                onChange={(e) => setNewGroupName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') {
                    e.preventDefault();
                    setIsCreatingGroup(false);
                  }
                }}
                placeholder="Group name..."
                className="w-full bg-zinc-950 border border-workspace-border rounded px-2 py-1 text-xs text-workspace-text placeholder:text-zinc-500 focus:outline-none focus:border-blue-500"
              />
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1">
                  {BOOKMARK_GROUP_COLORS.map((color) => (
                    <button
                      key={color}
                      type="button"
                      onClick={() => setNewGroupColor(color)}
                      className={`w-3.5 h-3.5 rounded-full transition-transform ${
                        newGroupColor === color
                          ? 'ring-2 ring-white ring-offset-1 ring-offset-zinc-900 scale-110'
                          : 'opacity-70 hover:opacity-100'
                      }`}
                      style={{ backgroundColor: color }}
                    />
                  ))}
                </div>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setIsCreatingGroup(false)}
                    className="px-1.5 py-0.5 rounded text-[11px] text-zinc-400 hover:text-zinc-200"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={!newGroupName.trim()}
                    className="px-2 py-0.5 rounded text-[11px] font-medium bg-blue-600 hover:bg-blue-500 disabled:opacity-40 text-white"
                  >
                    Add
                  </button>
                </div>
              </div>
            </form>
          )}

          {(!uiState.groupsSectionCollapsed || isFiltering) && (
            <div className="px-1.5 space-y-1">
              {filteredGroups.length > 0 ? (
                filteredGroups.map((group) => {
                  const isCollapsed = !isFiltering && uiState.collapsedGroupIds.includes(group.id);
                  const realGroupIndex = bookmarks.groups.findIndex((g) => g.id === group.id);
                  const openableCount = collectOpenableGroupNotePaths(group, root).length;
                  const headerDropKey = `grp:${group.id}`;
                  const isEditingThisGroup = editingGroupId === group.id;

                  return (
                    <div key={group.id} className="space-y-0.5">
                      {isEditingThisGroup ? (
                        <form
                          onSubmit={commitEditGroup}
                          className="mx-0.5 p-2 rounded-lg bg-zinc-900/90 border border-blue-500/60 space-y-2"
                        >
                          <input
                            type="text"
                            autoFocus
                            value={editGroupName}
                            onChange={(e) => setEditGroupName(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Escape') {
                                e.preventDefault();
                                setEditingGroupId(null);
                              }
                            }}
                            className="w-full bg-zinc-950 border border-workspace-border rounded px-2 py-1 text-xs text-workspace-text focus:outline-none focus:border-blue-500"
                          />
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-1">
                              {BOOKMARK_GROUP_COLORS.map((color) => (
                                <button
                                  key={color}
                                  type="button"
                                  onClick={() => setEditGroupColor(color)}
                                  className={`w-3.5 h-3.5 rounded-full transition-transform ${
                                    editGroupColor === color
                                      ? 'ring-2 ring-white ring-offset-1 ring-offset-zinc-900 scale-110'
                                      : 'opacity-70 hover:opacity-100'
                                  }`}
                                  style={{ backgroundColor: color }}
                                />
                              ))}
                            </div>
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => setEditingGroupId(null)}
                                className="px-1.5 py-0.5 rounded text-[11px] text-zinc-400 hover:text-zinc-200"
                              >
                                Cancel
                              </button>
                              <button
                                type="submit"
                                className="px-2 py-0.5 rounded text-[11px] font-medium bg-blue-600 hover:bg-blue-500 text-white"
                              >
                                Save
                              </button>
                            </div>
                          </div>
                        </form>
                      ) : (
                        <div
                          draggable={!isFiltering}
                          onDragStart={(e) => {
                            setDragPayload({
                              kind: 'group',
                              groupId: group.id,
                              fromIndex: realGroupIndex,
                            });
                            e.dataTransfer.setData('text/plain', group.id);
                            e.dataTransfer.effectAllowed = 'move';
                          }}
                          onDragOver={(e) => {
                            if (!dragPayload) return;
                            if (dragPayload.kind === 'group' && dragPayload.groupId !== group.id) {
                              e.preventDefault();
                              e.dataTransfer.dropEffect = 'move';
                              setDropTargetKey(headerDropKey);
                            } else if (
                              dragPayload.kind === 'item' &&
                              dragPayload.fromGroupId !== group.id
                            ) {
                              e.preventDefault();
                              e.dataTransfer.dropEffect = 'move';
                              setDropTargetKey(headerDropKey);
                            }
                          }}
                          onDrop={(e) => {
                            e.preventDefault();
                            if (dragPayload?.kind === 'group' && realGroupIndex >= 0) {
                              onReorderGroups(dragPayload.fromIndex, realGroupIndex);
                            } else if (
                              dragPayload?.kind === 'item' &&
                              dragPayload.fromGroupId !== group.id
                            ) {
                              onMoveItemBetweenGroups(
                                dragPayload.fromGroupId,
                                group.id,
                                dragPayload.path
                              );
                            }
                            clearDrag();
                          }}
                          onDragEnd={clearDrag}
                          onClick={() => toggleGroupCollapsed(group.id)}
                          onContextMenu={(e) => openGroupContextMenu(e, group)}
                          className={`group flex items-center justify-between gap-1 px-1.5 py-1 rounded text-xs cursor-pointer transition-colors ${
                            dropTargetKey === headerDropKey
                              ? 'bg-blue-500/20 ring-1 ring-blue-400/70 text-blue-100'
                              : 'text-zinc-300 hover:bg-workspace-surface'
                          }`}
                        >
                          <div className="flex items-center gap-1.5 min-w-0 flex-1">
                            {isCollapsed ? (
                              <ChevronRight className="w-3.5 h-3.5 text-zinc-500 shrink-0" />
                            ) : (
                              <ChevronDown className="w-3.5 h-3.5 text-zinc-500 shrink-0" />
                            )}
                            <span
                              className="w-2.5 h-2.5 rounded-full shrink-0"
                              style={{ backgroundColor: group.color || BOOKMARK_GROUP_COLORS[0] }}
                            />
                            <span className="truncate font-medium">{group.name}</span>
                            <span className="text-[10px] font-mono text-zinc-500 shrink-0">
                              {group.items.length}
                            </span>
                          </div>
                          <div className="hidden group-hover:flex items-center gap-0.5 shrink-0">
                            <button
                              type="button"
                              disabled={openableCount === 0}
                              onClick={(e) => {
                                e.stopPropagation();
                                onOpenAllInGroup(group);
                              }}
                              title="Open all notes in group"
                              className="p-0.5 rounded hover:bg-workspace-border text-zinc-400 hover:text-blue-400 disabled:opacity-30 disabled:pointer-events-none"
                            >
                              <Layers className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                startEditGroup(group);
                              }}
                              title="Rename or change group color"
                              className="p-0.5 rounded hover:bg-workspace-border text-zinc-400 hover:text-zinc-200"
                            >
                              <Edit3 className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                if (
                                  confirm(
                                    `Delete bookmark group "${group.name}"? Notes themselves will not be deleted.`
                                  )
                                ) {
                                  onDeleteGroup(group.id);
                                }
                              }}
                              title="Delete group"
                              className="p-0.5 rounded hover:bg-workspace-border text-zinc-400 hover:text-red-400"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          </div>
                        </div>
                      )}

                      {!isCollapsed && (
                        <div className="pl-3 space-y-0.5">
                          {group.items.length > 0 ? (
                            group.items.map((item) => {
                              const baseName = getBaseName(item.path);
                              const exists = isPathInTree(root, item.path);
                              const isSelected = !item.isDir && activeFilePath === item.path;
                              const itemKey = `item:${group.id}:${item.path}`;
                              const isEditing = editingLabelKey === itemKey;
                              const sourceGroup = bookmarks.groups.find((g) => g.id === group.id);
                              const realIndex = sourceGroup
                                ? sourceGroup.items.findIndex((i) => i.path === item.path)
                                : -1;

                              if (isEditing) {
                                return (
                                  <form
                                    key={item.path}
                                    onSubmit={(e) => {
                                      e.preventDefault();
                                      onUpdateItemLabel(group.id, item.path, editLabelValue);
                                      setEditingLabelKey(null);
                                    }}
                                    className="flex items-center gap-1 px-2 py-1"
                                  >
                                    <input
                                      type="text"
                                      autoFocus
                                      value={editLabelValue}
                                      onChange={(e) => setEditLabelValue(e.target.value)}
                                      onKeyDown={(e) => {
                                        if (e.key === 'Escape') {
                                          e.preventDefault();
                                          setEditingLabelKey(null);
                                        }
                                      }}
                                      onBlur={() => {
                                        onUpdateItemLabel(group.id, item.path, editLabelValue);
                                        setEditingLabelKey(null);
                                      }}
                                      placeholder={baseName}
                                      className="flex-1 min-w-0 bg-zinc-900 border border-blue-500 rounded px-1.5 py-0.5 text-xs text-workspace-text focus:outline-none"
                                    />
                                  </form>
                                );
                              }

                              return (
                                <div
                                  key={item.path}
                                  draggable={!isFiltering}
                                  onDragStart={(e) => {
                                    e.stopPropagation();
                                    setDragPayload({
                                      kind: 'item',
                                      fromGroupId: group.id,
                                      path: item.path,
                                      fromIndex: realIndex,
                                    });
                                    e.dataTransfer.setData('text/plain', item.path);
                                    e.dataTransfer.effectAllowed = 'move';
                                  }}
                                  onDragOver={(e) => {
                                    if (dragPayload?.kind !== 'item') return;
                                    if (
                                      dragPayload.fromGroupId === group.id &&
                                      dragPayload.path === item.path
                                    ) {
                                      return;
                                    }
                                    e.preventDefault();
                                    e.stopPropagation();
                                    e.dataTransfer.dropEffect = 'move';
                                    setDropTargetKey(itemKey);
                                  }}
                                  onDrop={(e) => {
                                    e.preventDefault();
                                    e.stopPropagation();
                                    if (dragPayload?.kind === 'item' && realIndex >= 0) {
                                      if (dragPayload.fromGroupId === group.id) {
                                        onReorderGroupItems(
                                          group.id,
                                          dragPayload.fromIndex,
                                          realIndex
                                        );
                                      } else {
                                        onMoveItemBetweenGroups(
                                          dragPayload.fromGroupId,
                                          group.id,
                                          dragPayload.path,
                                          realIndex
                                        );
                                      }
                                    }
                                    clearDrag();
                                  }}
                                  onDragEnd={clearDrag}
                                  onClick={() => {
                                    if (!exists) {
                                      onMissingClick(item.path);
                                    } else if (item.isDir) {
                                      onRevealFolderInExplorer(item.path);
                                    } else {
                                      onOpenFile(item.path);
                                    }
                                  }}
                                  onContextMenu={(e) => openItemContextMenu(e, group, item)}
                                  title={exists ? item.path : `${item.path} (missing)`}
                                  className={`group flex items-center gap-1.5 px-2 py-1 rounded text-xs cursor-pointer transition-colors ${
                                    dropTargetKey === itemKey
                                      ? 'ring-1 ring-blue-400/70 bg-blue-500/15'
                                      : isSelected
                                      ? 'bg-workspace-accent/20 text-blue-400 font-medium'
                                      : exists
                                      ? 'text-workspace-muted hover:text-workspace-text hover:bg-workspace-surface'
                                      : 'text-zinc-500 opacity-70 hover:opacity-100 hover:bg-workspace-surface/60'
                                  }`}
                                >
                                  {item.isDir ? (
                                    <Folder
                                      className={`w-3.5 h-3.5 shrink-0 ${
                                        exists ? 'text-amber-400' : 'text-zinc-500'
                                      }`}
                                    />
                                  ) : (
                                    getFileIcon(baseName, !exists)
                                  )}
                                  <div className="flex items-baseline gap-1.5 min-w-0 flex-1">
                                    <span className="truncate">{item.label || baseName}</span>
                                    {item.label && (
                                      <span className="truncate text-[10px] text-zinc-500 font-normal">
                                        {baseName}
                                      </span>
                                    )}
                                  </div>
                                  {!exists && (
                                    <span className="px-1 py-0.2 rounded bg-amber-500/15 border border-amber-500/30 text-[9px] text-amber-300 shrink-0">
                                      Missing
                                    </span>
                                  )}
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      onRemoveItemFromGroup(group.id, item.path);
                                    }}
                                    title="Remove from group"
                                    className="opacity-0 group-hover:opacity-100 p-0.5 rounded hover:bg-workspace-border text-zinc-500 hover:text-zinc-200 transition-opacity shrink-0"
                                  >
                                    <X className="w-3 h-3" />
                                  </button>
                                </div>
                              );
                            })
                          ) : (
                            <div className="px-2 py-1 text-[11px] text-zinc-500 italic">
                              Empty group
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })
              ) : isFiltering ? (
                <div className="px-2.5 py-3 text-[11px] text-zinc-500 text-center">
                  No matching bookmarks found.
                </div>
              ) : (
                !isCreatingGroup && (
                  <div className="px-2.5 py-3 text-center space-y-2">
                    <p className="text-[11px] text-zinc-500">
                      Organize related notes and folders into bookmark groups.
                    </p>
                    <button
                      type="button"
                      onClick={() => setIsCreatingGroup(true)}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-workspace-surface hover:bg-workspace-border border border-workspace-border text-xs text-zinc-200 transition-colors"
                    >
                      <Plus className="w-3.5 h-3.5 text-blue-400" />
                      <span>Create Bookmark Group</span>
                    </button>
                  </div>
                )
              )}
            </div>
          )}
        </div>
      </div>

      {contextMenu && (
        <ContextMenu
          x={contextMenu.x}
          y={contextMenu.y}
          items={contextMenu.items}
          onClose={() => setContextMenu(null)}
        />
      )}
    </div>
  );
};
