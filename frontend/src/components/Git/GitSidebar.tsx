import React, { useState } from 'react';
import { GitStatus } from '../../types/workspace';
import { gitCommit, gitPush, gitPull } from '../../utils/api';
import { GitBranch, ArrowUp, ArrowDown, RefreshCw, CheckCircle2, AlertCircle, Loader2 } from 'lucide-react';

interface GitSidebarProps {
  status: GitStatus | null;
  onRefresh: () => void;
  onClose: () => void;
}

export const GitSidebar: React.FC<GitSidebarProps> = ({
  status,
  onRefresh,
  onClose,
}) => {
  const [message, setMessage] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  if (!status) return null;

  const handleCommit = async (andPush = false) => {
    if (!message.trim()) return;
    setLoading(true);
    setError('');
    setSuccess('');
    try {
      await gitCommit(message);
      if (andPush) {
        await gitPush();
        setSuccess('Committed and pushed to remote!');
      } else {
        setSuccess('Changes committed successfully!');
      }
      setMessage('');
      onRefresh();
    } catch (err: any) {
      setError(err.message || 'Git commit failed');
    } finally {
      setLoading(false);
    }
  };

  const handlePull = async () => {
    setLoading(true);
    setError('');
    setSuccess('');
    try {
      await gitPull();
      setSuccess('Pulled latest changes from remote!');
      onRefresh();
    } catch (err: any) {
      setError(err.message || 'Git pull failed');
    } finally {
      setLoading(false);
    }
  };

  if (!status.isRepo) {
    return (
      <div className="w-80 bg-workspace-bg border-r border-workspace-border flex flex-col h-full select-none p-4">
        <div className="flex items-center justify-between pb-3 border-b border-workspace-border">
          <span className="text-xs font-semibold uppercase text-workspace-muted">
            Source Control
          </span>
          <button onClick={onClose} className="text-xs text-zinc-500 hover:text-zinc-300">
            Close
          </button>
        </div>
        <div className="text-center text-xs text-zinc-500 mt-12">
          Current workspace is not a Git repository.
        </div>
      </div>
    );
  }

  const totalChanges = status.modified.length + status.untracked.length + status.staged.length;

  return (
    <div className="w-80 bg-workspace-bg border-r border-workspace-border flex flex-col h-full select-none shrink-0">
      <div className="flex items-center justify-between px-3 py-2 border-b border-workspace-border">
        <div className="flex items-center gap-1.5 text-xs font-medium text-workspace-text">
          <GitBranch className="w-3.5 h-3.5 text-orange-400" />
          <span>{status.branch || 'main'}</span>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={onRefresh}
            title="Refresh Git Status"
            className="p-1 hover:bg-workspace-surface rounded text-zinc-400 hover:text-zinc-200"
          >
            <RefreshCw className="w-3 h-3" />
          </button>
          <button onClick={onClose} className="text-xs text-zinc-500 hover:text-zinc-300">
            Close
          </button>
        </div>
      </div>

      {/* Sync summary */}
      <div className="flex items-center justify-between px-4 py-2 border-b border-workspace-border bg-workspace-surface/30 text-xs text-zinc-400">
        <div className="flex items-center gap-3">
          <span className="flex items-center gap-1" title="Commits ahead of remote">
            <ArrowUp className="w-3 h-3 text-emerald-400" /> {status.ahead}
          </span>
          <span className="flex items-center gap-1" title="Commits behind remote">
            <ArrowDown className="w-3 h-3 text-blue-400" /> {status.behind}
          </span>
        </div>
        <button
          onClick={handlePull}
          disabled={loading}
          className="text-xs text-blue-400 hover:underline flex items-center gap-1"
        >
          Pull from Remote
        </button>
      </div>

      {/* Commit Box */}
      <div className="p-3 border-b border-workspace-border space-y-2">
        <textarea
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          placeholder="Commit message..."
          rows={3}
          className="w-full bg-workspace-surface border border-workspace-border rounded p-2 text-xs text-workspace-text focus:outline-none focus:border-workspace-accent resize-none placeholder:text-zinc-500"
        />

        {error && (
          <div className="text-[11px] text-red-400 flex items-center gap-1">
            <AlertCircle className="w-3 h-3 shrink-0" />
            <span className="truncate">{error}</span>
          </div>
        )}

        {success && (
          <div className="text-[11px] text-emerald-400 flex items-center gap-1">
            <CheckCircle2 className="w-3 h-3 shrink-0" />
            <span className="truncate">{success}</span>
          </div>
        )}

        <div className="flex items-center gap-2">
          <button
            onClick={() => handleCommit(false)}
            disabled={loading || !message.trim() || totalChanges === 0}
            className="flex-1 py-1.5 px-2 bg-workspace-surface hover:bg-workspace-border disabled:opacity-50 rounded text-xs text-zinc-300 transition-colors"
          >
            {loading ? <Loader2 className="w-3.5 h-3.5 animate-spin mx-auto" /> : 'Commit'}
          </button>
          <button
            onClick={() => handleCommit(true)}
            disabled={loading || !message.trim() || totalChanges === 0}
            className="flex-1 py-1.5 px-2 bg-orange-600 hover:bg-orange-500 disabled:opacity-50 rounded text-xs text-white font-medium transition-colors"
          >
            Commit & Push
          </button>
        </div>
      </div>

      {/* Changes list */}
      <div className="flex-1 overflow-y-auto p-3 space-y-3">
        <div>
          <div className="text-[11px] font-semibold text-zinc-500 uppercase tracking-wider mb-1 flex items-center justify-between">
            <span>Changes ({totalChanges})</span>
          </div>

          {totalChanges === 0 ? (
            <div className="text-xs text-zinc-500 mt-2">Working tree clean</div>
          ) : (
            <div className="space-y-1">
              {status.modified.map((file) => (
                <div key={file} className="flex items-center justify-between text-xs py-0.5 text-amber-400">
                  <span className="truncate font-mono text-[11px]">{file}</span>
                  <span className="text-[10px] font-semibold">M</span>
                </div>
              ))}
              {status.untracked.map((file) => (
                <div key={file} className="flex items-center justify-between text-xs py-0.5 text-emerald-400">
                  <span className="truncate font-mono text-[11px]">{file}</span>
                  <span className="text-[10px] font-semibold">U</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
