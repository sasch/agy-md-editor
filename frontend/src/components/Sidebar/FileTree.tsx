import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { FileNode } from '../../types/workspace';
import {
  Folder,
  FolderOpen,
  FileText,
  FileCode,
  Image,
  ChevronRight,
  ChevronDown,
  ChevronsDownUp,
  ChevronsUpDown,
  Plus,
  FilePlus,
  FolderPlus,
  FolderInput,
  RefreshCw,
  Trash2,
  FileEdit,
  Copy,
  File,
  ExternalLink,
  ArrowUpDown,
  Check,
  Search,
  X,
  Workflow,
  PenTool,
  Clock,
  Pin,
  Bookmark,
} from 'lucide-react';
import { isExcalidrawFile, isMermaidFile } from '../../utils/diagramFiles';
import { RecentFileEntry, formatCompactRelativeTime } from '../../utils/recentFiles';
import {
  ExplorerNotePrefill,
  NewNoteConfig,
  buildExplorerNewNotePrefill,
  resolveExplorerNewFileName,
} from '../../utils/noteTemplates';
import { getAncestorFolderPaths, isPathInTree } from '../../utils/fileTreeUtils';
import { ContextMenu, ContextMenuItem } from '../Common/ContextMenu';
import { MoveItemModal, MoveTargetItem } from './MoveItemModal';

export type ExplorerSortMode = 'name-asc' | 'name-desc' | 'modified-desc' | 'modified-asc';

const SORT_OPTIONS: { mode: ExplorerSortMode; label: string }[] = [
  { mode: 'name-asc', label: 'Name (A–Z)' },
  { mode: 'name-desc', label: 'Name (Z–A)' },
  { mode: 'modified-desc', label: 'Modified (Newest)' },
  { mode: 'modified-asc', label: 'Modified (Oldest)' },
];

const SORT_STORAGE_KEY = 'agy_explorer_sort_mode';
const RECENT_OPEN_STORAGE_KEY = 'agy_recent_section_open';

interface FileTreeProps {
  root: FileNode | null;
  workspaceRoot?: string;
  activeFilePath?: string;
  recentFiles?: RecentFileEntry[];
  newNoteConfig?: NewNoteConfig;
  onOpenFile: (path: string) => void;
  onTogglePinRecent?: (path: string) => void;
  onRemoveRecent?: (path: string) => void;
  onClearRecent?: () => void;
  onCreateFile: (parentPath: string, name: string, isDir: boolean) => Promise<void>;
  onRenameItem: (oldPath: string, newPath: string) => Promise<boolean>;
  onMoveItem: (sourcePath: string, targetDirPath: string) => Promise<boolean>;
  onDeleteFile: (path: string) => void;
  onRefresh: () => void;
  onCopyFileName: (path: string) => void;
  onCopyRelativePath: (path: string) => void;
  onCopyFullPath: (path: string) => void;
  onOpenExternal?: (path: string) => void;
  onRevealInFileManager?: (path: string) => void;
  revealRequest?: { path: string; nonce: number; expandTarget?: boolean } | null;
  onRevealHandled?: (nonce: number) => void;
  isPathPinned?: (path: string) => boolean;
  isPathBookmarked?: (path: string) => boolean;
  onTogglePinNote?: (path: string) => void;
  onOpenBookmarkModal?: (target: { path: string; isDir: boolean }) => void;
  onSetupWorkspace?: () => void;
}

interface CreatingState {
  parentPath: string;
  isDir: boolean;
  defaultExt?: '.md' | '.mmd' | '.excalidraw';
  prefill?: ExplorerNotePrefill;
}

interface DragState {
  path: string;
  isDir: boolean;
}

function getParentDir(path: string): string {
  const idx = path.lastIndexOf('/');
  return idx === -1 ? '' : path.slice(0, idx);
}

function isValidDropTarget(source: DragState | null, targetDir: string): boolean {
  if (!source) return false;
  if (getParentDir(source.path) === targetDir) return false;
  if (source.isDir) {
    if (targetDir === source.path || targetDir.startsWith(`${source.path}/`)) {
      return false;
    }
  }
  return true;
}

function compareNodes(a: FileNode, b: FileNode, sortMode: ExplorerSortMode): number {
  // Always keep folders before files
  if (a.isDir !== b.isDir) {
    return a.isDir ? -1 : 1;
  }

  const nameCmp = a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' });

  // Folders are always sorted alphabetically (A-Z with natural numbering)
  if (a.isDir && b.isDir) {
    return nameCmp;
  }

  if (sortMode === 'name-asc') return nameCmp;
  if (sortMode === 'name-desc') return -nameCmp;

  const timeA = a.modTime ? Date.parse(a.modTime) || 0 : 0;
  const timeB = b.modTime ? Date.parse(b.modTime) || 0 : 0;
  if (timeA !== timeB) {
    return sortMode === 'modified-desc' ? timeB - timeA : timeA - timeB;
  }
  return nameCmp;
}

function sortAndFilterTree(
  node: FileNode | null,
  sortMode: ExplorerSortMode,
  filterQuery: string
): FileNode | null {
  if (!node) return null;
  const q = filterQuery.trim().toLowerCase();

  const processChildren = (children: FileNode[] | undefined, forceIncludeAll: boolean): FileNode[] => {
    if (!children) return [];
    const out: FileNode[] = [];
    for (const child of children) {
      if (!q || forceIncludeAll) {
        out.push({
          ...child,
          children: child.isDir ? processChildren(child.children, forceIncludeAll) : undefined,
        });
        continue;
      }

      const nameMatches = child.name.toLowerCase().includes(q);
      if (child.isDir) {
        if (nameMatches) {
          out.push({
            ...child,
            children: processChildren(child.children, true),
          });
        } else {
          const filteredKids = processChildren(child.children, false);
          if (filteredKids.length > 0) {
            out.push({
              ...child,
              children: filteredKids,
            });
          }
        }
      } else if (nameMatches) {
        out.push(child);
      }
    }
    out.sort((a, b) => compareNodes(a, b, sortMode));
    return out;
  };

  return {
    ...node,
    children: processChildren(node.children, false),
  };
}

const getFileIcon = (name: string) => {
  if (isExcalidrawFile(name)) return <PenTool className="w-3.5 h-3.5 text-indigo-400 shrink-0" />;
  if (isMermaidFile(name)) return <Workflow className="w-3.5 h-3.5 text-purple-400 shrink-0" />;
  const ext = name.split('.').pop()?.toLowerCase();
  if (ext === 'md' || ext === 'markdown') return <FileText className="w-3.5 h-3.5 text-blue-400 shrink-0" />;
  if (['png', 'jpg', 'jpeg', 'gif', 'svg', 'webp'].includes(ext || ''))
    return <Image className="w-3.5 h-3.5 text-emerald-400 shrink-0" />;
  return <FileCode className="w-3.5 h-3.5 text-zinc-400 shrink-0" />;
};

function getNewFilePlaceholder(creating: CreatingState): string {
  if (creating.isDir) return 'Folder name...';
  if (creating.defaultExt === '.mmd') return 'Diagram name (defaults to .mmd)...';
  if (creating.defaultExt === '.excalidraw') return 'Drawing name (defaults to .excalidraw)...';
  return 'File name (defaults to .md)...';
}

interface InlineInputRowProps {
  level: number;
  isDir: boolean;
  initialValue?: string;
  selectBaseName?: boolean;
  cursorPosition?: number;
  cancelIfUnchangedOnBlur?: boolean;
  placeholder: string;
  onSubmit: (value: string) => void;
  onCancel: () => void;
}

const InlineInputRow: React.FC<InlineInputRowProps> = ({
  level,
  isDir,
  initialValue = '',
  selectBaseName = false,
  cursorPosition,
  cancelIfUnchangedOnBlur = false,
  placeholder,
  onSubmit,
  onCancel,
}) => {
  const [value, setValue] = useState(initialValue);
  const inputRef = useRef<HTMLInputElement>(null);
  const doneRef = useRef(false);

  useEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.focus();
    if (typeof cursorPosition === 'number') {
      const pos = Math.max(0, Math.min(cursorPosition, initialValue.length));
      el.setSelectionRange(pos, pos);
    } else if (initialValue) {
      if (selectBaseName && !isDir) {
        const dotIdx = initialValue.lastIndexOf('.');
        if (dotIdx > 0) {
          el.setSelectionRange(0, dotIdx);
        } else {
          el.select();
        }
      } else {
        el.select();
      }
    }
  }, [initialValue, selectBaseName, cursorPosition, isDir]);

  const finishSubmit = () => {
    if (doneRef.current) return;
    doneRef.current = true;
    const trimmed = value.trim();
    if (!trimmed) {
      onCancel();
      return;
    }
    onSubmit(trimmed);
  };

  const finishCancel = () => {
    if (doneRef.current) return;
    doneRef.current = true;
    onCancel();
  };

  const handleBlur = () => {
    if (cancelIfUnchangedOnBlur && value === initialValue) {
      finishCancel();
      return;
    }
    finishSubmit();
  };

  const paddingLeft = isDir ? level * 12 + 8 : level * 12 + 20;

  return (
    <div
      style={{ paddingLeft: `${paddingLeft}px` }}
      className="flex items-center gap-1.5 py-0.5 pr-2"
      onClick={(e) => e.stopPropagation()}
    >
      {isDir ? (
        <Folder className="w-4 h-4 text-amber-400 shrink-0" />
      ) : (
        getFileIcon(value || 'note.md')
      )}
      <input
        ref={inputRef}
        type="text"
        value={value}
        onChange={(e) => setValue(e.target.value)}
        placeholder={placeholder}
        onKeyDown={(e) => {
          e.stopPropagation();
          if (e.key === 'Enter') {
            e.preventDefault();
            finishSubmit();
          } else if (e.key === 'Escape') {
            e.preventDefault();
            finishCancel();
          }
        }}
        onBlur={handleBlur}
        className="flex-1 min-w-0 bg-zinc-900 text-workspace-text text-xs px-1.5 py-0.5 rounded border border-blue-500 focus:outline-none placeholder:text-zinc-500"
      />
    </div>
  );
};

interface TreeNodeProps {
  node: FileNode;
  level: number;
  activeFilePath?: string;
  focusedPath: string | null;
  revealedPath: string | null;
  collapsedPaths: Set<string>;
  isFiltering: boolean;
  creating: CreatingState | null;
  renamingPath: string | null;
  draggedNode: DragState | null;
  dropTargetDir: string | null;
  onToggleFolder: (path: string) => void;
  onFocusNode: (path: string) => void;
  onOpenFile: (path: string) => void;
  onSubmitCreate: (parentPath: string, rawName: string, isDir: boolean) => void;
  onCancelCreate: () => void;
  onSubmitRename: (oldPath: string, newName: string) => void;
  onCancelRename: () => void;
  onNodeContextMenu: (e: React.MouseEvent, node: FileNode) => void;
  onNodeDragStart: (e: React.DragEvent, node: FileNode) => void;
  onNodeDragOver: (e: React.DragEvent, node: FileNode) => void;
  onNodeDrop: (e: React.DragEvent, node: FileNode) => void;
  onNodeDragEnd: () => void;
}

const TreeNode: React.FC<TreeNodeProps> = ({
  node,
  level,
  activeFilePath,
  focusedPath,
  revealedPath,
  collapsedPaths,
  isFiltering,
  creating,
  renamingPath,
  draggedNode,
  dropTargetDir,
  onToggleFolder,
  onFocusNode,
  onOpenFile,
  onSubmitCreate,
  onCancelCreate,
  onSubmitRename,
  onCancelRename,
  onNodeContextMenu,
  onNodeDragStart,
  onNodeDragOver,
  onNodeDrop,
  onNodeDragEnd,
}) => {
  const isOpen = isFiltering ? true : !collapsedPaths.has(node.path);
  const isSelected = activeFilePath === node.path;
  const isFocused = focusedPath === node.path;
  const isRevealed = revealedPath === node.path;
  const isRenaming = renamingPath === node.path;
  const isDraggingThis = draggedNode?.path === node.path;
  const isDropHighlight = node.isDir && dropTargetDir === node.path;

  if (isRenaming) {
    return (
      <div>
        <InlineInputRow
          level={level}
          isDir={node.isDir}
          initialValue={node.name}
          selectBaseName={!node.isDir}
          placeholder={node.isDir ? 'Folder name...' : 'File name...'}
          onSubmit={(newName) => onSubmitRename(node.path, newName)}
          onCancel={onCancelRename}
        />
        {node.isDir && isOpen && node.children && (
          <div>
            {node.children.map((child) => (
              <TreeNode
                key={child.path}
                node={child}
                level={level + 1}
                activeFilePath={activeFilePath}
                focusedPath={focusedPath}
                revealedPath={revealedPath}
                collapsedPaths={collapsedPaths}
                isFiltering={isFiltering}
                creating={creating}
                renamingPath={renamingPath}
                draggedNode={draggedNode}
                dropTargetDir={dropTargetDir}
                onToggleFolder={onToggleFolder}
                onFocusNode={onFocusNode}
                onOpenFile={onOpenFile}
                onSubmitCreate={onSubmitCreate}
                onCancelCreate={onCancelCreate}
                onSubmitRename={onSubmitRename}
                onCancelRename={onCancelRename}
                onNodeContextMenu={onNodeContextMenu}
                onNodeDragStart={onNodeDragStart}
                onNodeDragOver={onNodeDragOver}
                onNodeDrop={onNodeDrop}
                onNodeDragEnd={onNodeDragEnd}
              />
            ))}
          </div>
        )}
      </div>
    );
  }

  if (node.isDir) {
    const isCreatingHere = creating?.parentPath === node.path;

    return (
      <div>
        <div
          data-tree-path={node.path}
          draggable={!creating && !renamingPath}
          onDragStart={(e) => onNodeDragStart(e, node)}
          onDragOver={(e) => onNodeDragOver(e, node)}
          onDrop={(e) => onNodeDrop(e, node)}
          onDragEnd={onNodeDragEnd}
          onClick={() => {
            onFocusNode(node.path);
            onToggleFolder(node.path);
          }}
          onContextMenu={(e) => onNodeContextMenu(e, node)}
          title={node.name}
          style={{ paddingLeft: `${level * 12 + 8}px` }}
          className={`flex items-center py-1 pr-2 cursor-pointer text-xs rounded transition-colors ${
            isDraggingThis ? 'opacity-40' : ''
          } ${
            isDropHighlight
              ? 'bg-blue-500/20 text-blue-200 ring-1 ring-blue-400/70'
              : isFocused
              ? 'bg-workspace-surface/80 text-workspace-text'
              : 'text-workspace-muted hover:text-workspace-text hover:bg-workspace-surface'
          } ${isRevealed ? 'tree-reveal-flash' : ''}`}
        >
          <div className="flex items-center gap-1.5 min-w-0 flex-1">
            {isOpen ? (
              <ChevronDown className="w-3.5 h-3.5 shrink-0 text-zinc-500" />
            ) : (
              <ChevronRight className="w-3.5 h-3.5 shrink-0 text-zinc-500" />
            )}
            {isOpen ? (
              <FolderOpen className="w-4 h-4 text-amber-400 shrink-0" />
            ) : (
              <Folder className="w-4 h-4 text-amber-400 shrink-0" />
            )}
            <span className="truncate font-medium">{node.name}</span>
          </div>
        </div>

        {(isOpen || isCreatingHere) && (
          <div>
            {isCreatingHere && (
              <InlineInputRow
                level={level + 1}
                isDir={creating.isDir}
                initialValue={creating.prefill?.initialValue}
                cursorPosition={
                  creating.prefill?.isDatedPrefill ? creating.prefill.cursorPosition : undefined
                }
                cancelIfUnchangedOnBlur={Boolean(creating.prefill?.isDatedPrefill)}
                placeholder={getNewFilePlaceholder(creating)}
                onSubmit={(rawName) => onSubmitCreate(node.path, rawName, creating.isDir)}
                onCancel={onCancelCreate}
              />
            )}
            {node.children?.map((child) => (
              <TreeNode
                key={child.path}
                node={child}
                level={level + 1}
                activeFilePath={activeFilePath}
                focusedPath={focusedPath}
                revealedPath={revealedPath}
                collapsedPaths={collapsedPaths}
                isFiltering={isFiltering}
                creating={creating}
                renamingPath={renamingPath}
                draggedNode={draggedNode}
                dropTargetDir={dropTargetDir}
                onToggleFolder={onToggleFolder}
                onFocusNode={onFocusNode}
                onOpenFile={onOpenFile}
                onSubmitCreate={onSubmitCreate}
                onCancelCreate={onCancelCreate}
                onSubmitRename={onSubmitRename}
                onCancelRename={onCancelRename}
                onNodeContextMenu={onNodeContextMenu}
                onNodeDragStart={onNodeDragStart}
                onNodeDragOver={onNodeDragOver}
                onNodeDrop={onNodeDrop}
                onNodeDragEnd={onNodeDragEnd}
              />
            ))}
          </div>
        )}
      </div>
    );
  }

  return (
    <div
      data-tree-path={node.path}
      draggable={!creating && !renamingPath}
      onDragStart={(e) => onNodeDragStart(e, node)}
      onDragOver={(e) => onNodeDragOver(e, node)}
      onDrop={(e) => onNodeDrop(e, node)}
      onDragEnd={onNodeDragEnd}
      onClick={() => {
        onFocusNode(node.path);
        onOpenFile(node.path);
      }}
      onContextMenu={(e) => onNodeContextMenu(e, node)}
      title={node.name}
      style={{ paddingLeft: `${level * 12 + 20}px` }}
      className={`flex items-center py-1 pr-2 cursor-pointer text-xs rounded transition-colors ${
        isDraggingThis ? 'opacity-40' : ''
      } ${
        isSelected
          ? 'bg-workspace-accent/20 text-blue-400 font-medium'
          : isFocused
          ? 'bg-workspace-surface/80 text-workspace-text'
          : 'text-workspace-muted hover:text-workspace-text hover:bg-workspace-surface'
      } ${isRevealed ? 'tree-reveal-flash' : ''}`}
    >
      <div className="flex items-center gap-1.5 min-w-0 flex-1">
        {getFileIcon(node.name)}
        <span className="truncate">{node.name}</span>
      </div>
    </div>
  );
};

const getAllFolderPaths = (node: FileNode | null): string[] => {
  if (!node) return [];
  const paths: string[] = [];
  const traverse = (n: FileNode) => {
    if (n.isDir) {
      if (n.path !== '') {
        paths.push(n.path);
      }
      if (n.children) {
        n.children.forEach(traverse);
      }
    }
  };
  traverse(node);
  return paths;
};

export const FileTree: React.FC<FileTreeProps> = ({
  root,
  workspaceRoot,
  activeFilePath,
  recentFiles = [],
  newNoteConfig,
  onOpenFile,
  onTogglePinRecent,
  onRemoveRecent,
  onClearRecent,
  onCreateFile,
  onRenameItem,
  onMoveItem,
  onDeleteFile,
  onRefresh,
  onCopyFileName,
  onCopyRelativePath,
  onCopyFullPath,
  onOpenExternal,
  onRevealInFileManager,
  revealRequest,
  onRevealHandled,
  isPathPinned,
  isPathBookmarked,
  onTogglePinNote,
  onOpenBookmarkModal,
  onSetupWorkspace,
}) => {
  const [contextMenu, setContextMenu] = useState<{
    x: number;
    y: number;
    node: FileNode | null;
  } | null>(null);

  const explorerContainerRef = useRef<HTMLDivElement>(null);
  const [focusedPath, setFocusedPath] = useState<string | null>(null);
  const [revealedPath, setRevealedPath] = useState<string | null>(null);
  const [pendingScrollPath, setPendingScrollPath] = useState<{
    path: string;
    nonce: number;
  } | null>(null);
  const lastHandledRevealNonceRef = useRef<number | null>(null);
  const revealFlashTimerRef = useRef<number | null>(null);
  const revealFlashRafRef = useRef<number | null>(null);
  const [creating, setCreating] = useState<CreatingState | null>(null);
  const [renamingPath, setRenamingPath] = useState<string | null>(null);
  const [moveModalItem, setMoveModalItem] = useState<MoveTargetItem | null>(null);

  const [filterQuery, setFilterQuery] = useState('');
  const [isRecentOpen, setIsRecentOpen] = useState<boolean>(() => {
    const saved = localStorage.getItem(RECENT_OPEN_STORAGE_KEY);
    return saved !== null ? saved === 'true' : true;
  });

  const toggleRecentSection = () => {
    setIsRecentOpen((prev) => {
      const next = !prev;
      localStorage.setItem(RECENT_OPEN_STORAGE_KEY, String(next));
      return next;
    });
  };
  const [sortMode, setSortMode] = useState<ExplorerSortMode>(() => {
    const saved = localStorage.getItem(SORT_STORAGE_KEY);
    if (
      saved === 'name-asc' ||
      saved === 'name-desc' ||
      saved === 'modified-desc' ||
      saved === 'modified-asc'
    ) {
      return saved;
    }
    return 'name-asc';
  });
  const [sortMenuPos, setSortMenuPos] = useState<{ x: number; y: number } | null>(null);
  const sortButtonRef = useRef<HTMLButtonElement>(null);
  const sortMenuRef = useRef<HTMLDivElement>(null);

  const [draggedNode, setDraggedNode] = useState<DragState | null>(null);
  const [dropTargetDir, setDropTargetDir] = useState<string | null>(null);
  const hoverExpandTimerRef = useRef<{ path: string; id: number } | null>(null);

  const clearHoverExpandTimer = useCallback(() => {
    if (hoverExpandTimerRef.current !== null) {
      window.clearTimeout(hoverExpandTimerRef.current.id);
      hoverExpandTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      clearHoverExpandTimer();
      if (revealFlashTimerRef.current !== null) {
        window.clearTimeout(revealFlashTimerRef.current);
      }
      if (revealFlashRafRef.current !== null) {
        window.cancelAnimationFrame(revealFlashRafRef.current);
      }
    };
  }, [clearHoverExpandTimer]);

  // Close sort dropdown on outside click, Escape, or window resize
  useEffect(() => {
    if (!sortMenuPos) return;
    const handleMouseDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        sortMenuRef.current &&
        !sortMenuRef.current.contains(target) &&
        sortButtonRef.current &&
        !sortButtonRef.current.contains(target)
      ) {
        setSortMenuPos(null);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSortMenuPos(null);
    };
    const handleResize = () => setSortMenuPos(null);
    document.addEventListener('mousedown', handleMouseDown);
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('resize', handleResize);
    return () => {
      document.removeEventListener('mousedown', handleMouseDown);
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('resize', handleResize);
    };
  }, [sortMenuPos]);

  const handleToggleSortMenu = () => {
    if (sortMenuPos) {
      setSortMenuPos(null);
      return;
    }
    const rect = sortButtonRef.current?.getBoundingClientRect();
    if (!rect) return;
    const menuWidth = 192;
    const x = Math.max(8, Math.min(rect.left, window.innerWidth - menuWidth - 8));
    const y = rect.bottom + 4;
    setSortMenuPos({ x, y });
  };

  const handleChangeSortMode = (mode: ExplorerSortMode) => {
    setSortMode(mode);
    localStorage.setItem(SORT_STORAGE_KEY, mode);
    setSortMenuPos(null);
  };

  const storageKey = useMemo(() => {
    const ws = workspaceRoot || root?.path || 'default';
    return `agy_collapsed_folders_${ws}`;
  }, [workspaceRoot, root?.path]);

  // Load persisted collapsed paths from localStorage; default empty means all folders expanded
  const [collapsedPaths, setCollapsedPaths] = useState<Set<string>>(() => {
    try {
      const ws = workspaceRoot || root?.path || 'default';
      const saved = localStorage.getItem(`agy_collapsed_folders_${ws}`);
      if (saved) {
        const arr = JSON.parse(saved);
        if (Array.isArray(arr)) return new Set<string>(arr);
      }
    } catch (e) {
      console.warn('Failed to load collapsed folders', e);
    }
    return new Set<string>();
  });

  // Reload persisted state when workspace changes
  useEffect(() => {
    try {
      const saved = localStorage.getItem(storageKey);
      if (saved) {
        const arr = JSON.parse(saved);
        if (Array.isArray(arr)) {
          setCollapsedPaths(new Set<string>(arr));
          return;
        }
      }
      setCollapsedPaths(new Set<string>());
    } catch (e) {
      console.warn('Failed to reload collapsed folders on workspace change', e);
    }
  }, [storageKey]);

  const persistCollapsedPaths = useCallback(
    (paths: Set<string>) => {
      try {
        localStorage.setItem(storageKey, JSON.stringify(Array.from(paths)));
      } catch (e) {
        console.warn('Failed to save collapsed folders to localStorage', e);
      }
    },
    [storageKey]
  );

  const expandFolderPath = useCallback(
    (folderPath: string) => {
      if (!folderPath) return;
      setCollapsedPaths((prev) => {
        if (!prev.has(folderPath)) return prev;
        const next = new Set(prev);
        next.delete(folderPath);
        persistCollapsedPaths(next);
        return next;
      });
    },
    [persistCollapsedPaths]
  );

  const remapCollapsedPathsForMove = useCallback(
    (oldPath: string, newPath: string) => {
      setCollapsedPaths((prev) => {
        let changed = false;
        const next = new Set<string>();
        const prefix = `${oldPath}/`;
        for (const p of prev) {
          if (p === oldPath) {
            next.add(newPath);
            changed = true;
          } else if (p.startsWith(prefix)) {
            next.add(newPath + p.slice(oldPath.length));
            changed = true;
          } else {
            next.add(p);
          }
        }
        if (changed) {
          persistCollapsedPaths(next);
          return next;
        }
        return prev;
      });
    },
    [persistCollapsedPaths]
  );

  const handleToggleFolder = (path: string) => {
    setCollapsedPaths((prev) => {
      const next = new Set(prev);
      if (next.has(path)) {
        next.delete(path);
      } else {
        next.add(path);
      }
      persistCollapsedPaths(next);
      return next;
    });
  };

  const handleCollapseAll = () => {
    const all = getAllFolderPaths(root);
    const next = new Set(all);
    setCollapsedPaths(next);
    persistCollapsedPaths(next);
  };

  const handleExpandAll = () => {
    const next = new Set<string>();
    setCollapsedPaths(next);
    persistCollapsedPaths(next);
  };

  const startCreating = (
    parentPath: string,
    isDir: boolean,
    defaultExt: '.md' | '.mmd' | '.excalidraw' = '.md'
  ) => {
    setRenamingPath(null);
    if (filterQuery) {
      setFilterQuery('');
    }
    if (parentPath) {
      expandFolderPath(parentPath);
    }
    const prefill =
      !isDir && defaultExt === '.md' && newNoteConfig
        ? buildExplorerNewNotePrefill(newNoteConfig)
        : undefined;
    setCreating({ parentPath, isDir, defaultExt, prefill });
  };

  const handleSubmitCreate = async (parentPath: string, rawName: string, isDir: boolean) => {
    const ext = creating?.defaultExt ?? '.md';
    const prefill = creating?.prefill;
    setCreating(null);
    const normalized = resolveExplorerNewFileName({
      rawInput: rawName,
      isDir,
      defaultExt: ext,
      prefill,
      config: newNoteConfig,
      parentPath,
      treeRoot: root,
    });
    if (!normalized) return;
    await onCreateFile(parentPath, normalized, isDir);
  };

  const handleSubmitRename = async (oldPath: string, rawNewName: string) => {
    setRenamingPath(null);
    const trimmed = rawNewName.trim();
    const currentName = oldPath.split('/').pop() || oldPath;
    if (
      !trimmed ||
      trimmed === currentName ||
      trimmed === '.' ||
      trimmed === '..' ||
      trimmed.includes('/') ||
      trimmed.includes('\\')
    ) {
      return;
    }
    const parent = getParentDir(oldPath);
    const newPath = parent ? `${parent}/${trimmed}` : trimmed;
    const ok = await onRenameItem(oldPath, newPath);
    if (ok) {
      remapCollapsedPathsForMove(oldPath, newPath);
      setFocusedPath(newPath);
    }
  };

  const handleExecuteMove = async (sourcePath: string, targetDirPath: string) => {
    const baseName = sourcePath.split('/').pop() || sourcePath;
    const newPath = targetDirPath ? `${targetDirPath}/${baseName}` : baseName;
    if (newPath === sourcePath) return;
    const ok = await onMoveItem(sourcePath, targetDirPath);
    if (ok) {
      remapCollapsedPathsForMove(sourcePath, newPath);
      if (targetDirPath) {
        expandFolderPath(targetDirPath);
      }
      setFocusedPath(newPath);
    }
  };

  const handleNodeContextMenu = (e: React.MouseEvent, node: FileNode) => {
    e.preventDefault();
    e.stopPropagation();
    setFocusedPath(node.path);
    setContextMenu({
      x: e.clientX,
      y: e.clientY,
      node,
    });
  };

  // Drag-and-drop handlers
  const handleNodeDragStart = (e: React.DragEvent, node: FileNode) => {
    setDraggedNode({ path: node.path, isDir: node.isDir });
    e.dataTransfer.setData('text/plain', node.path);
    e.dataTransfer.effectAllowed = 'move';
  };

  const handleNodeDragOver = (e: React.DragEvent, node: FileNode) => {
    if (!draggedNode) return;
    e.preventDefault();
    e.stopPropagation();

    const targetDir = node.isDir ? node.path : getParentDir(node.path);
    if (!isValidDropTarget(draggedNode, targetDir)) {
      e.dataTransfer.dropEffect = 'none';
      setDropTargetDir(null);
      clearHoverExpandTimer();
      return;
    }

    e.dataTransfer.dropEffect = 'move';
    setDropTargetDir(targetDir);

    // Auto-expand collapsed folder after hovering ~500ms
    if (node.isDir && collapsedPaths.has(node.path)) {
      if (hoverExpandTimerRef.current?.path !== node.path) {
        clearHoverExpandTimer();
        const folderToExpand = node.path;
        const id = window.setTimeout(() => {
          expandFolderPath(folderToExpand);
          hoverExpandTimerRef.current = null;
        }, 500);
        hoverExpandTimerRef.current = { path: folderToExpand, id };
      }
    } else {
      clearHoverExpandTimer();
    }
  };

  const handleNodeDrop = (e: React.DragEvent, node: FileNode) => {
    e.preventDefault();
    e.stopPropagation();
    clearHoverExpandTimer();

    const source = draggedNode;
    setDraggedNode(null);
    setDropTargetDir(null);

    if (!source) return;
    const targetDir = node.isDir ? node.path : getParentDir(node.path);
    if (!isValidDropTarget(source, targetDir)) return;

    handleExecuteMove(source.path, targetDir);
  };

  const handleNodeDragEnd = () => {
    clearHoverExpandTimer();
    setDraggedNode(null);
    setDropTargetDir(null);
  };

  const handleRootDragOver = (e: React.DragEvent) => {
    if (!draggedNode) return;
    e.preventDefault();
    clearHoverExpandTimer();
    if (isValidDropTarget(draggedNode, '')) {
      e.dataTransfer.dropEffect = 'move';
      setDropTargetDir('');
    } else {
      e.dataTransfer.dropEffect = 'none';
      setDropTargetDir(null);
    }
  };

  const handleRootDrop = (e: React.DragEvent) => {
    e.preventDefault();
    clearHoverExpandTimer();
    const source = draggedNode;
    setDraggedNode(null);
    setDropTargetDir(null);
    if (!source || !isValidDropTarget(source, '')) return;
    handleExecuteMove(source.path, '');
  };

  const handleRootDragLeave = (e: React.DragEvent) => {
    if (!e.currentTarget.contains(e.relatedTarget as Node)) {
      clearHoverExpandTimer();
      setDropTargetDir(null);
    }
  };

  // F2 keyboard shortcut to rename focused item when focus is inside explorer
  const handleExplorerKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== 'F2') return;
    const target = e.target as HTMLElement | null;
    if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) {
      return;
    }
    const targetPath = focusedPath || activeFilePath;
    if (!targetPath) return;
    e.preventDefault();
    setCreating(null);
    setRenamingPath(targetPath);
  };

  const getContextMenuItems = (): (ContextMenuItem | 'separator')[] => {
    if (!contextMenu) return [];
    const { node } = contextMenu;
    const items: (ContextMenuItem | 'separator')[] = [];

    if (!node) {
      return [
        {
          label: 'New File',
          icon: <FilePlus className="w-3.5 h-3.5 text-blue-400" />,
          onClick: () => startCreating('', false, '.md'),
        },
        {
          label: 'New Mermaid Diagram (.mmd)',
          icon: <Workflow className="w-3.5 h-3.5 text-purple-400" />,
          onClick: () => startCreating('', false, '.mmd'),
        },
        {
          label: 'New Excalidraw Drawing (.excalidraw)',
          icon: <PenTool className="w-3.5 h-3.5 text-indigo-400" />,
          onClick: () => startCreating('', false, '.excalidraw'),
        },
        {
          label: 'New Folder',
          icon: <FolderPlus className="w-3.5 h-3.5 text-amber-400" />,
          onClick: () => startCreating('', true),
        },
      ];
    }

    if (node.isDir) {
      items.push(
        {
          label: 'New File',
          icon: <FilePlus className="w-3.5 h-3.5 text-blue-400" />,
          onClick: () => startCreating(node.path, false, '.md'),
        },
        {
          label: 'New Mermaid Diagram (.mmd)',
          icon: <Workflow className="w-3.5 h-3.5 text-purple-400" />,
          onClick: () => startCreating(node.path, false, '.mmd'),
        },
        {
          label: 'New Excalidraw Drawing (.excalidraw)',
          icon: <PenTool className="w-3.5 h-3.5 text-indigo-400" />,
          onClick: () => startCreating(node.path, false, '.excalidraw'),
        },
        {
          label: 'New Folder',
          icon: <FolderPlus className="w-3.5 h-3.5 text-amber-400" />,
          onClick: () => startCreating(node.path, true),
        },
        'separator'
      );
    }

    if (node.isDir) {
      let addedDirAction = false;
      if (onOpenBookmarkModal) {
        items.push({
          label: isPathBookmarked?.(node.path)
            ? 'Edit Folder Bookmarks...'
            : 'Bookmark Folder to Group...',
          icon: <Bookmark className="w-3.5 h-3.5 text-blue-400" />,
          onClick: () => onOpenBookmarkModal({ path: node.path, isDir: true }),
        });
        addedDirAction = true;
      }
      if (onOpenExternal) {
        items.push({
          label: 'Open Folder in File Manager',
          icon: <ExternalLink className="w-3.5 h-3.5 text-sky-400" />,
          onClick: () => onOpenExternal(node.path),
        });
        addedDirAction = true;
      }
      if (addedDirAction) {
        items.push('separator');
      }
    } else {
      let addedFileAction = false;
      if (onOpenExternal) {
        items.push({
          label: 'Open in Default App',
          icon: <ExternalLink className="w-3.5 h-3.5 text-sky-400" />,
          onClick: () => onOpenExternal(node.path),
        });
        addedFileAction = true;
      }
      if (onRevealInFileManager) {
        items.push({
          label: 'Reveal in File Manager',
          icon: <FolderOpen className="w-3.5 h-3.5 text-amber-400" />,
          shortcut: 'Shift+Alt+R',
          onClick: () => onRevealInFileManager(node.path),
        });
        addedFileAction = true;
      }
      if (onTogglePinNote) {
        items.push({
          label: isPathPinned?.(node.path) ? 'Unpin Note' : 'Pin Note',
          icon: <Pin className="w-3.5 h-3.5 text-amber-400" />,
          shortcut: 'Shift+Alt+P',
          onClick: () => onTogglePinNote(node.path),
        });
        addedFileAction = true;
      }
      if (onOpenBookmarkModal) {
        items.push({
          label: isPathBookmarked?.(node.path) ? 'Edit Bookmarks...' : 'Bookmark to Group...',
          icon: <Bookmark className="w-3.5 h-3.5 text-blue-400" />,
          shortcut: 'Shift+Alt+B',
          onClick: () => onOpenBookmarkModal({ path: node.path, isDir: false }),
        });
        addedFileAction = true;
      }
      if (addedFileAction) {
        items.push('separator');
      }
    }

    items.push(
      {
        label: 'Copy File Name',
        icon: <File className="w-3.5 h-3.5 text-blue-400" />,
        shortcut: 'Ctrl+Alt+N',
        onClick: () => onCopyFileName(node.path),
      },
      {
        label: 'Copy Relative Path',
        icon: <Folder className="w-3.5 h-3.5 text-amber-400" />,
        shortcut: 'Ctrl+Alt+Shift+C',
        onClick: () => onCopyRelativePath(node.path),
      },
      {
        label: 'Copy Full Path',
        icon: <Copy className="w-3.5 h-3.5 text-emerald-400" />,
        shortcut: 'Ctrl+Alt+C',
        onClick: () => onCopyFullPath(node.path),
      },
      'separator',
      {
        label: 'Move to...',
        icon: <FolderInput className="w-3.5 h-3.5 text-blue-400" />,
        onClick: () =>
          setMoveModalItem({
            path: node.path,
            name: node.name,
            isDir: node.isDir,
          }),
      },
      {
        label: 'Rename',
        icon: <FileEdit className="w-3.5 h-3.5" />,
        shortcut: 'F2',
        onClick: () => {
          setCreating(null);
          setRenamingPath(node.path);
        },
      },
      {
        label: 'Delete',
        icon: <Trash2 className="w-3.5 h-3.5 text-red-400" />,
        danger: true,
        onClick: () => onDeleteFile(node.path),
      }
    );

    return items;
  };

  const processedRoot = useMemo(
    () => sortAndFilterTree(root, sortMode, filterQuery),
    [root, sortMode, filterQuery]
  );
  const isFiltering = filterQuery.trim().length > 0;
  const isRootDropHighlight = draggedNode !== null && dropTargetDir === '';

  useEffect(() => {
    if (!revealRequest || !root) return;
    if (lastHandledRevealNonceRef.current === revealRequest.nonce) return;
    if (!isPathInTree(root, revealRequest.path)) return;

    lastHandledRevealNonceRef.current = revealRequest.nonce;

    const pathsToExpand = getAncestorFolderPaths(revealRequest.path);
    if (revealRequest.expandTarget) {
      pathsToExpand.push(revealRequest.path);
    }
    if (pathsToExpand.length > 0) {
      setCollapsedPaths((prev) => {
        let changed = false;
        const next = new Set(prev);
        for (const folderPath of pathsToExpand) {
          if (next.delete(folderPath)) {
            changed = true;
          }
        }
        if (changed) {
          persistCollapsedPaths(next);
          return next;
        }
        return prev;
      });
    }

    if (filterQuery.trim() && !isPathInTree(processedRoot, revealRequest.path)) {
      setFilterQuery('');
    }

    setFocusedPath(revealRequest.path);
    setPendingScrollPath({ path: revealRequest.path, nonce: revealRequest.nonce });

    if (revealFlashTimerRef.current !== null) {
      window.clearTimeout(revealFlashTimerRef.current);
      revealFlashTimerRef.current = null;
    }
    if (revealFlashRafRef.current !== null) {
      window.cancelAnimationFrame(revealFlashRafRef.current);
      revealFlashRafRef.current = null;
    }

    const targetPath = revealRequest.path;
    const scheduleClear = () => {
      revealFlashTimerRef.current = window.setTimeout(() => {
        setRevealedPath((curr) => (curr === targetPath ? null : curr));
        revealFlashTimerRef.current = null;
      }, 1300);
    };

    if (revealedPath === targetPath) {
      setRevealedPath(null);
      revealFlashRafRef.current = window.requestAnimationFrame(() => {
        revealFlashRafRef.current = null;
        setRevealedPath(targetPath);
        scheduleClear();
      });
    } else {
      setRevealedPath(targetPath);
      scheduleClear();
    }

    onRevealHandled?.(revealRequest.nonce);
  }, [
    revealRequest,
    root,
    processedRoot,
    filterQuery,
    revealedPath,
    persistCollapsedPaths,
    onRevealHandled,
  ]);

  useEffect(() => {
    if (!pendingScrollPath) return;
    if (!isPathInTree(root, pendingScrollPath.path)) {
      setPendingScrollPath(null);
      return;
    }
    const container = explorerContainerRef.current;
    if (!container) return;

    const rows = container.querySelectorAll<HTMLElement>('[data-tree-path]');
    let targetEl: HTMLElement | null = null;
    for (const row of rows) {
      if (row.dataset.treePath === pendingScrollPath.path) {
        targetEl = row;
        break;
      }
    }
    if (!targetEl) return;

    targetEl.scrollIntoView({ block: 'center', behavior: 'smooth' });
    container.focus({ preventScroll: true });
    setPendingScrollPath(null);
  }, [pendingScrollPath, root, collapsedPaths, filterQuery, processedRoot]);

  const duplicateRecentNames = useMemo(() => {
    const counts = new Map<string, number>();
    for (const entry of recentFiles) {
      const base = entry.path.split(/[/\\]/).pop() || entry.path;
      counts.set(base, (counts.get(base) || 0) + 1);
    }
    const dups = new Set<string>();
    for (const [name, count] of counts.entries()) {
      if (count > 1) dups.add(name);
    }
    return dups;
  }, [recentFiles]);

  const hasUnpinnedRecent = useMemo(
    () => recentFiles.some((entry) => !entry.pinned),
    [recentFiles]
  );

  if (!workspaceRoot) {
    return (
      <div className="flex flex-col h-full bg-workspace-bg border-r border-workspace-border select-none">
        <div className="flex items-center justify-between px-3 py-2 border-b border-workspace-border shrink-0">
          <span className="text-xs font-semibold tracking-wider uppercase text-workspace-muted">
            Explorer
          </span>
        </div>
        <div className="flex-1 flex flex-col items-center justify-center text-center p-5 gap-3">
          <FolderOpen className="w-8 h-8 text-zinc-600 stroke-[1.4]" />
          <div className="space-y-1">
            <div className="text-xs font-medium text-zinc-300">No Workspace Open</div>
            <p className="text-[11px] text-zinc-500 leading-relaxed">
              Choose an existing notes folder, create a new one, or clone a Git repository.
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

  return (
    <div
      ref={explorerContainerRef}
      tabIndex={-1}
      onKeyDown={handleExplorerKeyDown}
      className="flex flex-col h-full bg-workspace-bg border-r border-workspace-border select-none focus:outline-none"
    >
      {/* Explorer Header */}
      <div className="flex items-center justify-between px-3 py-2 border-b border-workspace-border shrink-0">
        <span className="text-xs font-semibold tracking-wider uppercase text-workspace-muted">
          Explorer
        </span>
        <div className="flex items-center gap-0.5">
          {/* Sort Menu */}
          <button
            ref={sortButtonRef}
            onClick={handleToggleSortMenu}
            title="Sort Files"
            className={`p-1 rounded transition-colors ${
              sortMenuPos
                ? 'bg-workspace-surface text-blue-400'
                : 'hover:bg-workspace-surface text-workspace-muted hover:text-workspace-text'
            }`}
          >
            <ArrowUpDown className="w-3.5 h-3.5" />
          </button>
          {sortMenuPos && (
            <div
              ref={sortMenuRef}
              style={{ left: `${sortMenuPos.x}px`, top: `${sortMenuPos.y}px` }}
              className="fixed w-48 z-50 bg-zinc-900 border border-zinc-700/80 rounded-lg shadow-2xl py-1 text-xs"
            >
              <div className="px-2.5 py-1 text-[10px] uppercase tracking-wider text-zinc-500 font-semibold whitespace-nowrap">
                Sort Files
              </div>
              {SORT_OPTIONS.map((opt) => (
                <button
                  key={opt.mode}
                  onClick={() => handleChangeSortMode(opt.mode)}
                  className="w-full px-2.5 py-1.5 flex items-center justify-between text-zinc-300 hover:text-white hover:bg-zinc-800 transition-colors"
                >
                  <span>{opt.label}</span>
                  {sortMode === opt.mode && <Check className="w-3.5 h-3.5 text-blue-400" />}
                </button>
              ))}
            </div>
          )}

          <button
            onClick={handleExpandAll}
            title="Expand All Folders"
            className="p-1 hover:bg-workspace-surface text-workspace-muted hover:text-workspace-text rounded transition-colors"
          >
            <ChevronsUpDown className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={handleCollapseAll}
            title="Collapse All Folders"
            className="p-1 hover:bg-workspace-surface text-workspace-muted hover:text-workspace-text rounded transition-colors"
          >
            <ChevronsDownUp className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={() => startCreating('', false)}
            title="New File (Root)"
            className="p-1 hover:bg-workspace-surface text-workspace-muted hover:text-workspace-text rounded transition-colors"
          >
            <Plus className="w-4 h-4" />
          </button>
          <button
            onClick={() => startCreating('', true)}
            title="New Folder (Root)"
            className="p-1 hover:bg-workspace-surface text-workspace-muted hover:text-workspace-text rounded transition-colors"
          >
            <FolderPlus className="w-4 h-4" />
          </button>
          <button
            onClick={onRefresh}
            title="Refresh Explorer"
            className="p-1 hover:bg-workspace-surface text-workspace-muted hover:text-workspace-text rounded transition-colors"
          >
            <RefreshCw className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Inline Filename Filter */}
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
            placeholder="Filter files..."
            className="w-full bg-workspace-surface/70 border border-workspace-border rounded pl-7 pr-6 py-1 text-xs text-workspace-text placeholder:text-zinc-500 focus:outline-none focus:border-blue-500/70 transition-colors"
          />
          {filterQuery && (
            <button
              onClick={() => setFilterQuery('')}
              title="Clear filter (Esc)"
              className="absolute right-1.5 text-zinc-500 hover:text-zinc-200 p-0.5 rounded"
            >
              <X className="w-3 h-3" />
            </button>
          )}
        </div>
      </div>

      {/* Collapsible Recent Files Section */}
      {!isFiltering && recentFiles.length > 0 && (
        <div className="border-b border-workspace-border shrink-0">
          <div className="flex items-center justify-between px-2.5 py-1.5">
            <button
              type="button"
              onClick={toggleRecentSection}
              className="flex items-center gap-1.5 text-[11px] font-semibold tracking-wider uppercase text-workspace-muted hover:text-workspace-text transition-colors min-w-0"
            >
              {isRecentOpen ? (
                <ChevronDown className="w-3 h-3 shrink-0 text-zinc-500" />
              ) : (
                <ChevronRight className="w-3 h-3 shrink-0 text-zinc-500" />
              )}
              <Clock className="w-3 h-3 shrink-0 text-blue-400/80" />
              <span className="truncate">Recent</span>
              <span className="text-[10px] font-mono text-zinc-500 font-normal">
                {recentFiles.length}
              </span>
            </button>

            {onClearRecent && hasUnpinnedRecent && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onClearRecent();
                }}
                title="Clear unpinned recent files"
                className="text-[10px] text-zinc-500 hover:text-zinc-200 px-1.5 py-0.5 rounded hover:bg-workspace-surface transition-colors"
              >
                Clear
              </button>
            )}
          </div>

          {isRecentOpen && (
            <div className="max-h-48 overflow-y-auto px-1 pb-1.5 space-y-0.5">
              {recentFiles.map((entry) => {
                const fileName = entry.path.split(/[/\\]/).pop() || entry.path;
                const parentDir = getParentDir(entry.path);
                const showParent = duplicateRecentNames.has(fileName) && parentDir;
                const isSelected = activeFilePath === entry.path;

                return (
                  <div
                    key={entry.path}
                    onClick={() => onOpenFile(entry.path)}
                    title={entry.path}
                    className={`group flex items-center gap-1.5 pl-4 pr-1.5 py-1 cursor-pointer text-xs rounded transition-colors ${
                      isSelected
                        ? 'bg-workspace-accent/20 text-blue-400 font-medium'
                        : 'text-workspace-muted hover:text-workspace-text hover:bg-workspace-surface'
                    }`}
                  >
                    {getFileIcon(fileName)}
                    <div className="flex items-baseline gap-1.5 min-w-0 flex-1">
                      <span className="truncate">{fileName}</span>
                      {showParent && (
                        <span className="truncate text-[10px] text-zinc-500 font-normal">
                          {parentDir}
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-0.5 shrink-0">
                      {entry.pinned && (
                        <Pin className="w-3 h-3 text-amber-400/90 group-hover:hidden" />
                      )}
                      {!entry.pinned && (
                        <span className="text-[10px] font-mono text-zinc-500 group-hover:hidden pr-0.5">
                          {formatCompactRelativeTime(entry.lastUsedAt)}
                        </span>
                      )}

                      {onTogglePinRecent && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onTogglePinRecent(entry.path);
                          }}
                          title={entry.pinned ? 'Unpin from Recent' : 'Pin to top of Recent'}
                          className={`hidden group-hover:flex p-0.5 rounded hover:bg-workspace-border transition-colors ${
                            entry.pinned
                              ? 'text-amber-400 hover:text-amber-300'
                              : 'text-zinc-500 hover:text-zinc-200'
                          }`}
                        >
                          <Pin className="w-3 h-3" />
                        </button>
                      )}

                      {onRemoveRecent && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onRemoveRecent(entry.path);
                          }}
                          title="Remove from Recent"
                          className="hidden group-hover:flex p-0.5 rounded hover:bg-workspace-border text-zinc-500 hover:text-zinc-200 transition-colors"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Tree Scroll Container (also serves as Workspace Root drop target) */}
      <div
        onDragOver={handleRootDragOver}
        onDrop={handleRootDrop}
        onDragLeave={handleRootDragLeave}
        onContextMenu={(e) => {
          e.preventDefault();
          setContextMenu({ x: e.clientX, y: e.clientY, node: null });
        }}
        className={`flex-1 overflow-y-auto p-1 py-2 transition-colors ${
          isRootDropHighlight ? 'bg-blue-500/10 ring-1 ring-inset ring-blue-400/60' : ''
        }`}
      >
        {isRootDropHighlight && (
          <div className="mx-1 mb-1.5 px-2 py-1 rounded bg-blue-500/20 border border-blue-400/40 text-[11px] text-blue-200 text-center">
            Drop to move to workspace root
          </div>
        )}

        {creating?.parentPath === '' && (
          <InlineInputRow
            level={0}
            isDir={creating.isDir}
            initialValue={creating.prefill?.initialValue}
            cursorPosition={
              creating.prefill?.isDatedPrefill ? creating.prefill.cursorPosition : undefined
            }
            cancelIfUnchangedOnBlur={Boolean(creating.prefill?.isDatedPrefill)}
            placeholder={getNewFilePlaceholder(creating)}
            onSubmit={(rawName) => handleSubmitCreate('', rawName, creating.isDir)}
            onCancel={() => setCreating(null)}
          />
        )}

        {processedRoot?.children && processedRoot.children.length > 0 ? (
          processedRoot.children.map((child) => (
            <TreeNode
              key={child.path}
              node={child}
              level={0}
              activeFilePath={activeFilePath}
              focusedPath={focusedPath}
              revealedPath={revealedPath}
              collapsedPaths={collapsedPaths}
              isFiltering={isFiltering}
              creating={creating}
              renamingPath={renamingPath}
              draggedNode={draggedNode}
              dropTargetDir={dropTargetDir}
              onToggleFolder={handleToggleFolder}
              onFocusNode={setFocusedPath}
              onOpenFile={onOpenFile}
              onSubmitCreate={handleSubmitCreate}
              onCancelCreate={() => setCreating(null)}
              onSubmitRename={handleSubmitRename}
              onCancelRename={() => setRenamingPath(null)}
              onNodeContextMenu={handleNodeContextMenu}
              onNodeDragStart={handleNodeDragStart}
              onNodeDragOver={handleNodeDragOver}
              onNodeDrop={handleNodeDrop}
              onNodeDragEnd={handleNodeDragEnd}
            />
          ))
        ) : isFiltering ? (
          <div className="px-3 py-6 text-center text-xs text-zinc-500">
            No matching files found.
          </div>
        ) : null}
      </div>

      {/* Context Menu */}
      {contextMenu && (
        <ContextMenu
          x={contextMenu.x}
          y={contextMenu.y}
          items={getContextMenuItems()}
          onClose={() => setContextMenu(null)}
        />
      )}

      {/* Move to... Modal */}
      <MoveItemModal
        isOpen={moveModalItem !== null}
        item={moveModalItem}
        root={root}
        onClose={() => setMoveModalItem(null)}
        onMove={handleExecuteMove}
      />
    </div>
  );
};
