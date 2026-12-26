import React, { useState } from 'react';
import { TabItem } from '../../types/workspace';
import { X, FileText, Plus, Copy, File, Folder, FolderSearch, FolderOpen, Pin, Bookmark, Workflow, PenTool } from 'lucide-react';
import { ContextMenu, ContextMenuItem } from '../Common/ContextMenu';
import { isExcalidrawFile, isMermaidFile } from '../../utils/diagramFiles';

interface TabBarProps {
  tabs: TabItem[];
  activeTabId: string | null;
  onSelectTab: (id: string) => void;
  onCloseTab: (id: string, e?: React.MouseEvent) => void;
  onCloseOtherTabs?: (id: string) => void;
  onNewTab: () => void;
  onCopyFileName: (path: string) => void;
  onCopyRelativePath: (path: string) => void;
  onCopyFullPath: (path: string) => void;
  canRevealInExplorer?: (tab: TabItem) => boolean;
  canRevealInFileManager?: (tab: TabItem) => boolean;
  onRevealInExplorer?: (tab: TabItem) => void;
  onRevealInFileManager?: (tab: TabItem) => void;
  canPinOrBookmark?: (tab: TabItem) => boolean;
  isTabPinned?: (tab: TabItem) => boolean;
  isTabBookmarked?: (tab: TabItem) => boolean;
  onTogglePinTab?: (tab: TabItem) => void;
  onBookmarkTab?: (tab: TabItem) => void;
}

export const TabBar: React.FC<TabBarProps> = ({
  tabs,
  activeTabId,
  onSelectTab,
  onCloseTab,
  onCloseOtherTabs,
  onNewTab,
  onCopyFileName,
  onCopyRelativePath,
  onCopyFullPath,
  canRevealInExplorer,
  canRevealInFileManager,
  onRevealInExplorer,
  onRevealInFileManager,
  canPinOrBookmark,
  isTabPinned,
  isTabBookmarked,
  onTogglePinTab,
  onBookmarkTab,
}) => {
  const [contextMenu, setContextMenu] = useState<{
    x: number;
    y: number;
    tab: TabItem;
  } | null>(null);

  const handleTabContextMenu = (e: React.MouseEvent, tab: TabItem) => {
    e.preventDefault();
    setContextMenu({
      x: e.clientX,
      y: e.clientY,
      tab,
    });
  };

  const getContextMenuItems = (): (ContextMenuItem | 'separator')[] => {
    if (!contextMenu) return [];
    const { tab } = contextMenu;
    return [
      {
        label: 'Copy File Name',
        icon: <File className="w-3.5 h-3.5 text-blue-400" />,
        shortcut: 'Ctrl+Alt+N',
        onClick: () => onCopyFileName(tab.path),
      },
      {
        label: 'Copy Relative Path',
        icon: <Folder className="w-3.5 h-3.5 text-amber-400" />,
        shortcut: 'Ctrl+Alt+Shift+C',
        onClick: () => onCopyRelativePath(tab.path),
      },
      {
        label: 'Copy Full Path',
        icon: <Copy className="w-3.5 h-3.5 text-emerald-400" />,
        shortcut: 'Ctrl+Alt+C',
        onClick: () => onCopyFullPath(tab.path),
      },
      ...(onRevealInExplorer || onRevealInFileManager || onTogglePinTab || onBookmarkTab
        ? [
            'separator' as const,
            ...(onTogglePinTab
              ? [
                  {
                    label: isTabPinned?.(tab) ? 'Unpin Note' : 'Pin Note',
                    icon: <Pin className="w-3.5 h-3.5 text-amber-400" />,
                    shortcut: 'Shift+Alt+P',
                    disabled: !(canPinOrBookmark ? canPinOrBookmark(tab) : true),
                    onClick: () => onTogglePinTab(tab),
                  },
                ]
              : []),
            ...(onBookmarkTab
              ? [
                  {
                    label: isTabBookmarked?.(tab) ? 'Edit Bookmarks...' : 'Bookmark to Group...',
                    icon: <Bookmark className="w-3.5 h-3.5 text-blue-400" />,
                    shortcut: 'Shift+Alt+B',
                    disabled: !(canPinOrBookmark ? canPinOrBookmark(tab) : true),
                    onClick: () => onBookmarkTab(tab),
                  },
                ]
              : []),
            ...(onRevealInExplorer
              ? [
                  {
                    label: 'Reveal in Explorer',
                    icon: <FolderSearch className="w-3.5 h-3.5 text-blue-400" />,
                    shortcut: 'Shift+Alt+E',
                    disabled: !(canRevealInExplorer ? canRevealInExplorer(tab) : true),
                    onClick: () => onRevealInExplorer(tab),
                  },
                ]
              : []),
            ...(onRevealInFileManager
              ? [
                  {
                    label: 'Reveal in File Manager',
                    icon: <FolderOpen className="w-3.5 h-3.5 text-amber-400" />,
                    shortcut: 'Shift+Alt+R',
                    disabled: !(canRevealInFileManager ? canRevealInFileManager(tab) : true),
                    onClick: () => onRevealInFileManager(tab),
                  },
                ]
              : []),
          ]
        : []),
      'separator',
      {
        label: 'Close Tab',
        shortcut: 'Ctrl+W',
        onClick: () => onCloseTab(tab.id),
      },
      ...(onCloseOtherTabs
        ? [
            {
              label: 'Close Others',
              onClick: () => onCloseOtherTabs(tab.id),
            },
          ]
        : []),
    ];
  };

  return (
    <div className="flex items-center bg-workspace-bg border-b border-workspace-border overflow-x-auto select-none no-scrollbar h-9 shrink-0">
      <div className="flex items-center flex-1 h-full min-w-0">
        {tabs.map((tab) => {
          const isActive = tab.id === activeTabId;
          return (
            <div
              key={tab.id}
              onClick={() => onSelectTab(tab.id)}
              onContextMenu={(e) => handleTabContextMenu(e, tab)}
              onAuxClick={(e) => {
                if (e.button === 1) {
                  e.preventDefault();
                  onCloseTab(tab.id);
                }
              }}
              title={`${tab.name}\nRight-click for options`}
              className={`group relative flex items-center gap-2 h-full px-3 text-xs border-r border-workspace-border cursor-pointer transition-colors max-w-[200px] min-w-[120px] ${
                isActive
                  ? 'bg-workspace-surface text-workspace-text border-t-2 border-t-workspace-accent font-medium'
                  : 'bg-workspace-bg text-workspace-muted hover:bg-workspace-surface/50 hover:text-workspace-text'
              }`}
            >
              {isExcalidrawFile(tab.name) ? (
                <PenTool className={`w-3.5 h-3.5 shrink-0 ${isActive ? 'text-indigo-400' : 'text-indigo-400/70'}`} />
              ) : isMermaidFile(tab.name) ? (
                <Workflow className={`w-3.5 h-3.5 shrink-0 ${isActive ? 'text-purple-400' : 'text-purple-400/70'}`} />
              ) : (
                <FileText className={`w-3.5 h-3.5 shrink-0 ${isActive ? 'text-workspace-accent' : 'text-workspace-muted'}`} />
              )}
              <span className="truncate flex-1">{tab.name}</span>

              {tab.isDirty ? (
                <div className="flex items-center justify-center w-4 h-4">
                  <span className="w-2 h-2 rounded-full bg-workspace-accent group-hover:hidden" />
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      onCloseTab(tab.id, e);
                    }}
                    className="hidden group-hover:flex items-center justify-center w-4 h-4 rounded hover:bg-workspace-border text-workspace-muted hover:text-workspace-text"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              ) : (
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    onCloseTab(tab.id, e);
                  }}
                  className="opacity-0 group-hover:opacity-100 flex items-center justify-center w-4 h-4 rounded hover:bg-workspace-border text-workspace-muted hover:text-workspace-text transition-opacity"
                >
                  <X className="w-3 h-3" />
                </button>
              )}
            </div>
          );
        })}
      </div>

      {/* Right Tab Bar Actions */}
      <div className="flex items-center h-full border-l border-workspace-border shrink-0">
        {/* New Tab Button */}
        <button
          onClick={onNewTab}
          title="New Note (Ctrl+N)"
          className="flex items-center justify-center h-full px-2.5 text-workspace-muted hover:text-workspace-text hover:bg-workspace-surface transition-colors"
        >
          <Plus className="w-4 h-4" />
        </button>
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
    </div>
  );
};
