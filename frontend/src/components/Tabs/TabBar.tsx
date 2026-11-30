import React, { useState, useRef, useEffect } from 'react';
import { TabItem } from '../../types/workspace';
import { X, FileText, Plus, Copy, File, Folder, ChevronDown } from 'lucide-react';
import { ContextMenu, ContextMenuItem } from '../Common/ContextMenu';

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
}) => {
  const [contextMenu, setContextMenu] = useState<{
    x: number;
    y: number;
    tab: TabItem;
  } | null>(null);

  const [isQuickCopyOpen, setIsQuickCopyOpen] = useState(false);
  const quickCopyRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (quickCopyRef.current && !quickCopyRef.current.contains(e.target as Node)) {
        setIsQuickCopyOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const activeTab = tabs.find((t) => t.id === activeTabId);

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
              <FileText className={`w-3.5 h-3.5 shrink-0 ${isActive ? 'text-workspace-accent' : 'text-workspace-muted'}`} />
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
        {/* Quick Copy Dropdown for Active Tab */}
        {activeTab && (
          <div ref={quickCopyRef} className="relative h-full">
            <button
              onClick={() => setIsQuickCopyOpen(!isQuickCopyOpen)}
              title="Copy active note path or file name"
              className="flex items-center gap-1 h-full px-2 text-zinc-400 hover:text-zinc-200 hover:bg-workspace-surface transition-colors border-r border-workspace-border"
            >
              <Copy className="w-3.5 h-3.5 text-blue-400" />
              <ChevronDown className="w-3 h-3" />
            </button>

            {isQuickCopyOpen && (
              <div className="absolute right-0 top-full mt-1 w-56 bg-zinc-900 border border-zinc-700/80 rounded-lg shadow-2xl py-1 z-50 animate-in fade-in zoom-in-95 duration-100 text-xs">
                <div className="px-3 py-1 text-[10px] text-zinc-500 font-medium uppercase tracking-wider border-b border-zinc-800">
                  Copy Note Info
                </div>
                <button
                  onClick={() => {
                    setIsQuickCopyOpen(false);
                    onCopyFileName(activeTab.path);
                  }}
                  className="w-full px-3 py-1.5 flex items-center justify-between text-zinc-300 hover:text-white hover:bg-zinc-800 transition-colors"
                >
                  <span className="flex items-center gap-2">
                    <File className="w-3.5 h-3.5 text-blue-400" />
                    <span>Copy File Name</span>
                  </span>
                  <kbd className="text-[10px] text-zinc-500 font-mono">Ctrl+Alt+N</kbd>
                </button>
                <button
                  onClick={() => {
                    setIsQuickCopyOpen(false);
                    onCopyRelativePath(activeTab.path);
                  }}
                  className="w-full px-3 py-1.5 flex items-center justify-between text-zinc-300 hover:text-white hover:bg-zinc-800 transition-colors"
                >
                  <span className="flex items-center gap-2">
                    <Folder className="w-3.5 h-3.5 text-amber-400" />
                    <span>Copy Relative Path</span>
                  </span>
                </button>
                <button
                  onClick={() => {
                    setIsQuickCopyOpen(false);
                    onCopyFullPath(activeTab.path);
                  }}
                  className="w-full px-3 py-1.5 flex items-center justify-between text-zinc-300 hover:text-white hover:bg-zinc-800 transition-colors"
                >
                  <span className="flex items-center gap-2">
                    <Copy className="w-3.5 h-3.5 text-emerald-400" />
                    <span>Copy Full Path</span>
                  </span>
                  <kbd className="text-[10px] text-zinc-500 font-mono">Ctrl+Alt+C</kbd>
                </button>
              </div>
            )}
          </div>
        )}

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
