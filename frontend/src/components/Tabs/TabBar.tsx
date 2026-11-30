import React from 'react';
import { TabItem } from '../../types/workspace';
import { X, FileText, Plus } from 'lucide-react';

interface TabBarProps {
  tabs: TabItem[];
  activeTabId: string | null;
  onSelectTab: (id: string) => void;
  onCloseTab: (id: string, e?: React.MouseEvent) => void;
  onNewTab: () => void;
}

export const TabBar: React.FC<TabBarProps> = ({
  tabs,
  activeTabId,
  onSelectTab,
  onCloseTab,
  onNewTab,
}) => {
  return (
    <div className="flex items-center bg-workspace-bg border-b border-workspace-border overflow-x-auto select-none no-scrollbar h-9 shrink-0">
      <div className="flex items-center flex-1 h-full min-w-0">
        {tabs.map((tab) => {
          const isActive = tab.id === activeTabId;
          return (
            <div
              key={tab.id}
              onClick={() => onSelectTab(tab.id)}
              onAuxClick={(e) => {
                if (e.button === 1) {
                  // Middle click closes tab
                  e.preventDefault();
                  onCloseTab(tab.id);
                }
              }}
              title={tab.path}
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

      <button
        onClick={onNewTab}
        title="New Note (Ctrl+N)"
        className="flex items-center justify-center h-full px-2.5 text-workspace-muted hover:text-workspace-text hover:bg-workspace-surface transition-colors border-l border-workspace-border shrink-0"
      >
        <Plus className="w-4 h-4" />
      </button>
    </div>
  );
};
