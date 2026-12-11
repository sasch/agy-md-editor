import React, { useState, useEffect, useRef } from 'react';
import { fetchRecentWorkspaces, switchWorkspace, selectWorkspaceDialog } from '../../utils/api';
import { FolderOpen, X, Clock, ArrowRight, AlertCircle, Check, FolderSearch } from 'lucide-react';

interface WorkspaceModalProps {
  isOpen: boolean;
  currentWorkspace?: string;
  onClose: () => void;
  onBeforeSwitch?: () => Promise<boolean>;
  onSwitched: (newWorkspace: string) => void;
}

export const WorkspaceModal: React.FC<WorkspaceModalProps> = ({
  isOpen,
  currentWorkspace,
  onClose,
  onBeforeSwitch,
  onSwitched,
}) => {
  const [pathInput, setPathInput] = useState('');
  const [recentList, setRecentList] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isOpen) {
      setPathInput('');
      setError('');
      fetchRecentWorkspaces()
        .then((list) => setRecentList(Array.isArray(list) ? list : []))
        .catch(console.error);
      setTimeout(() => inputRef.current?.focus(), 50);
    }
  }, [isOpen]);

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

  const handleOpen = async (targetPath: string) => {
    const clean = targetPath.trim();
    if (!clean) return;

    setLoading(true);
    setError('');
    try {
      if (onBeforeSwitch) {
        const proceed = await onBeforeSwitch();
        if (!proceed) return;
      }
      const switched = await switchWorkspace(clean);
      onSwitched(switched);
      onClose();
    } catch (err: any) {
      setError(err?.message || (typeof err === 'string' ? err : '') || 'Failed to open directory');
    } finally {
      setLoading(false);
    }
  };

  const handleBrowse = async () => {
    try {
      const selected = await selectWorkspaceDialog();
      if (selected) {
        setPathInput(selected);
        await handleOpen(selected);
      }
    } catch (err: any) {
      setError(
        err?.message || (typeof err === 'string' ? err : '') || 'Failed to open directory dialog'
      );
    }
  };

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 select-none"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg bg-workspace-surface border border-workspace-border rounded-xl shadow-2xl p-6 flex flex-col"
      >
        {/* Header */}
        <div className="flex items-center justify-between pb-3 border-b border-workspace-border mb-4">
          <div className="flex items-center gap-2 text-sm font-semibold text-workspace-text">
            <FolderOpen className="w-4 h-4 text-blue-400" />
            <span>Open Workspace / Folder</span>
          </div>
          <button onClick={onClose} className="text-zinc-500 hover:text-zinc-300 p-1 cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Current Workspace Info */}
        {currentWorkspace && (
          <div className="mb-4 text-xs text-zinc-400">
            Current:{' '}
            <span className="font-mono text-zinc-200 bg-zinc-900 px-2 py-0.5 rounded border border-zinc-800">
              {currentWorkspace}
            </span>
          </div>
        )}

        {/* Input Form */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleOpen(pathInput);
          }}
          className="space-y-3 mb-5"
        >
          <div className="flex items-center gap-2">
            <input
              ref={inputRef}
              type="text"
              value={pathInput}
              onChange={(e) => setPathInput(e.target.value)}
              placeholder="Enter folder path (e.g. ~/Documents/Notes or /path)..."
              className="flex-1 bg-workspace-bg border border-workspace-border rounded-lg px-3 py-2 text-xs text-workspace-text focus:outline-none focus:border-blue-500 font-mono"
            />
            <button
              type="button"
              onClick={handleBrowse}
              title="Open System Folder Chooser Window"
              className="px-3 py-2 bg-zinc-800 hover:bg-zinc-700 text-zinc-200 hover:text-white rounded-lg text-xs font-medium flex items-center gap-1.5 transition-colors shrink-0 border border-zinc-700 cursor-pointer"
            >
              <FolderSearch className="w-3.5 h-3.5 text-blue-400" />
              <span>Browse Window...</span>
            </button>
            <button
              type="submit"
              disabled={loading || !pathInput.trim()}
              className="px-4 py-2 bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white rounded-lg text-xs font-medium flex items-center gap-1.5 transition-colors shrink-0 cursor-pointer"
            >
              <span>Open</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {error && (
            <div className="flex items-center gap-1.5 text-xs text-red-400">
              <AlertCircle className="w-3.5 h-3.5 shrink-0" />
              <span>{error}</span>
            </div>
          )}
        </form>

        {/* Recent Workspaces */}
        {recentList.length > 0 && (
          <div>
            <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase text-zinc-500 tracking-wider mb-2">
              <Clock className="w-3.5 h-3.5" />
              <span>Recent Workspaces</span>
            </div>
            <div className="space-y-1 max-h-48 overflow-y-auto">
              {recentList.map((rec) => {
                const isCurrent = rec === currentWorkspace;
                return (
                  <div
                    key={rec}
                    onClick={() => !isCurrent && handleOpen(rec)}
                    className={`flex items-center justify-between px-3 py-2 rounded-lg text-xs transition-colors ${
                      isCurrent
                        ? 'bg-blue-500/10 text-blue-400 border border-blue-500/20 cursor-default'
                        : 'bg-workspace-bg/50 hover:bg-workspace-bg text-zinc-300 cursor-pointer border border-transparent hover:border-zinc-700'
                    }`}
                  >
                    <span className="font-mono truncate mr-2">{rec}</span>
                    {isCurrent ? (
                      <span className="flex items-center gap-1 text-[10px] text-blue-400 font-medium shrink-0">
                        <Check className="w-3 h-3" /> Active
                      </span>
                    ) : (
                      <span className="text-[10px] text-zinc-500 hover:text-zinc-300 shrink-0">
                        Switch &rarr;
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
