import React, { useState, useEffect, useCallback, useRef } from 'react';
import { GitHistory, GitStatus } from '../../types/workspace';
import {
  gitCommit,
  gitPush,
  gitPull,
  gitClone,
  gitSetRemote,
  fetchGitHistory,
  openURL,
} from '../../utils/api';
import { GitGraphView } from './GitGraphView';
import {
  GitBranch,
  ArrowUp,
  ArrowDown,
  RefreshCw,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Link2,
  Copy,
  Check,
  ExternalLink,
  Pencil,
  Download,
  FolderPlus,
  GitCommitHorizontal,
  FileDiff,
} from 'lucide-react';

interface GitSidebarProps {
  hasWorkspace?: boolean;
  onSetupWorkspace?: () => void;
  status: GitStatus | null;
  onRefresh: () => void;
  onClose: () => void;
}

function toBrowserURL(remoteUrl: string): string | null {
  const trimmed = remoteUrl.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
    return trimmed.replace(/\.git$/, '');
  }
  const sshMatch = trimmed.match(/^git@([^:]+):(.+?)(\.git)?$/);
  if (sshMatch) {
    return `https://${sshMatch[1]}/${sshMatch[2]}`;
  }
  return null;
}

function repoNameFromUrl(url: string): string {
  const cleaned = url.trim().replace(/\/+$/, '').replace(/\.git$/, '');
  const parts = cleaned.split(/[/:]/);
  return parts[parts.length - 1] || 'repository';
}

export const GitSidebar: React.FC<GitSidebarProps> = ({
  hasWorkspace = true,
  onSetupWorkspace,
  status,
  onRefresh,
  onClose,
}) => {
  const [activeTab, setActiveTab] = useState<'changes' | 'graph'>('changes');
  const [message, setMessage] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  // Clone state (non-repo mode)
  const [cloneUrl, setCloneUrl] = useState('');
  const [cloning, setCloning] = useState(false);
  const [cloneError, setCloneError] = useState('');
  const [offerSubfolderFallback, setOfferSubfolderFallback] = useState(false);

  // Remote URL edit/copy state (active repo mode)
  const [isEditingRemote, setIsEditingRemote] = useState(false);
  const [remoteDraft, setRemoteDraft] = useState('');
  const [savingRemote, setSavingRemote] = useState(false);
  const [copiedRemote, setCopiedRemote] = useState(false);

  // History / Graph state
  const [history, setHistory] = useState<GitHistory | null>(null);
  const [historyLimit, setHistoryLimit] = useState(50);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyLoadingMore, setHistoryLoadingMore] = useState(false);
  const [historyError, setHistoryError] = useState('');
  const pendingLoadMoreRef = useRef(false);

  const loadHistory = useCallback(
    async (limit: number, isMore = false) => {
      if (!status?.isRepo) return;
      if (isMore) {
        setHistoryLoadingMore(true);
      } else {
        setHistoryLoading(true);
      }
      setHistoryError('');
      try {
        const res = await fetchGitHistory(limit);
        setHistory(res);
      } catch (err: any) {
        setHistoryError(err?.message || String(err) || 'Failed to fetch history');
      } finally {
        setHistoryLoading(false);
        setHistoryLoadingMore(false);
      }
    },
    [status?.isRepo]
  );

  useEffect(() => {
    if (status?.isRepo && activeTab === 'graph') {
      const isMore = pendingLoadMoreRef.current;
      pendingLoadMoreRef.current = false;
      loadHistory(historyLimit, isMore);
    }
  }, [status?.isRepo, status?.branch, status?.ahead, status?.behind, activeTab, historyLimit, loadHistory]);

  if (!hasWorkspace) {
    return (
      <div className="flex flex-col h-full bg-workspace-bg border-r border-workspace-border select-none w-full">
        <div className="flex items-center justify-between px-3 py-2 border-b border-workspace-border">
          <span className="text-xs font-semibold tracking-wider uppercase text-workspace-muted">
            Source Control
          </span>
          <button
            onClick={onClose}
            className="text-xs text-zinc-500 hover:text-zinc-300"
          >
            Close
          </button>
        </div>
        <div className="flex-1 flex flex-col items-center justify-center text-center p-5 gap-3">
          <GitBranch className="w-8 h-8 text-zinc-600 stroke-[1.4]" />
          <div className="space-y-1">
            <div className="text-xs font-medium text-zinc-300">No Workspace Open</div>
            <p className="text-[11px] text-zinc-500 leading-relaxed">
              Open a workspace folder or clone a Git repository to use Source Control.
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

  if (!status) return null;

  const handleRefreshAll = () => {
    onRefresh();
    if (status.isRepo && activeTab === 'graph') {
      loadHistory(historyLimit, false);
    }
  };

  const handleClone = async (intoSubfolder: boolean) => {
    const trimmed = cloneUrl.trim();
    if (!trimmed || cloning) return;
    setCloning(true);
    setCloneError('');
    setOfferSubfolderFallback(false);
    try {
      await gitClone(trimmed, intoSubfolder);
      setCloneUrl('');
      onRefresh();
    } catch (err: any) {
      const msg = err?.message || String(err) || 'Git clone failed';
      setCloneError(msg);
      if (!intoSubfolder && msg.toLowerCase().includes('not empty')) {
        setOfferSubfolderFallback(true);
      }
    } finally {
      setCloning(false);
    }
  };

  const handleStartEditRemote = () => {
    setRemoteDraft(status.remoteUrl || '');
    setIsEditingRemote(true);
    setError('');
  };

  const handleSaveRemote = async () => {
    const trimmed = remoteDraft.trim();
    if (!trimmed || savingRemote) return;
    setSavingRemote(true);
    setError('');
    setSuccess('');
    try {
      await gitSetRemote(trimmed);
      setIsEditingRemote(false);
      setSuccess('Remote origin URL updated!');
      onRefresh();
    } catch (err: any) {
      setError(err?.message || String(err) || 'Failed to update remote URL');
    } finally {
      setSavingRemote(false);
    }
  };

  const handleCopyRemote = () => {
    if (!status.remoteUrl) return;
    navigator.clipboard.writeText(status.remoteUrl).catch(() => {});
    setCopiedRemote(true);
    setTimeout(() => setCopiedRemote(false), 1500);
  };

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
      setError(err?.message || String(err) || 'Git commit failed');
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
      setError(err?.message || String(err) || 'Git pull failed');
    } finally {
      setLoading(false);
    }
  };

  const handleLoadMoreHistory = () => {
    pendingLoadMoreRef.current = true;
    setHistoryLimit((prev) => prev + 50);
  };

  // Non-repo workspace: Clone a GitHub URL into the open folder (or subfolder fallback)
  if (!status.isRepo) {
    const inferredName = repoNameFromUrl(cloneUrl);
    const isEmpty = status.workspaceEmpty !== false;

    return (
      <div className="w-full bg-workspace-bg border-r border-workspace-border flex flex-col h-full select-none">
        <div className="flex items-center justify-between px-3 py-2 border-b border-workspace-border">
          <span className="text-xs font-semibold uppercase text-workspace-muted">
            Source Control
          </span>
          <button onClick={onClose} className="text-xs text-zinc-500 hover:text-zinc-300">
            Close
          </button>
        </div>

        <div className="p-4 space-y-4 text-xs">
          <div className="space-y-1">
            <div className="text-zinc-200 font-medium">Clone a GitHub Repository</div>
            <p className="text-[11px] text-zinc-400 leading-relaxed">
              This folder is not a Git repository yet. Paste any public GitHub URL to clone it — no local Git installation required.
            </p>
          </div>

          <div className="space-y-2">
            <input
              type="text"
              value={cloneUrl}
              onChange={(e) => {
                setCloneUrl(e.target.value);
                setCloneError('');
                setOfferSubfolderFallback(false);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && cloneUrl.trim()) {
                  handleClone(!isEmpty);
                }
              }}
              placeholder="https://github.com/user/repo"
              className="w-full bg-workspace-surface border border-workspace-border rounded px-2.5 py-1.5 text-xs font-mono text-workspace-text focus:outline-none focus:border-blue-500 placeholder:text-zinc-500"
            />

            {!isEmpty && (
              <div className="rounded-md bg-amber-500/10 border border-amber-500/30 p-2.5 text-[11px] text-amber-300 leading-relaxed">
                The currently open folder is not empty. Clone into a subfolder{' '}
                <span className="font-mono text-amber-200">{inferredName}/</span> and switch to it?
              </div>
            )}

            {cloneError && (
              <div className="rounded-md bg-red-500/10 border border-red-500/30 p-2 text-[11px] text-red-400 flex items-start gap-1.5">
                <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                <span className="break-words">{cloneError}</span>
              </div>
            )}

            {isEmpty ? (
              <button
                type="button"
                onClick={() => handleClone(false)}
                disabled={cloning || !cloneUrl.trim()}
                className="w-full py-1.5 px-3 rounded bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white font-medium flex items-center justify-center gap-1.5 transition-colors"
              >
                {cloning ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>Cloning...</span>
                  </>
                ) : (
                  <>
                    <Download className="w-3.5 h-3.5" />
                    <span>Clone into Open Folder</span>
                  </>
                )}
              </button>
            ) : (
              <button
                type="button"
                onClick={() => handleClone(true)}
                disabled={cloning || !cloneUrl.trim()}
                className="w-full py-1.5 px-3 rounded bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white font-medium flex items-center justify-center gap-1.5 transition-colors"
              >
                {cloning ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>Cloning...</span>
                  </>
                ) : (
                  <>
                    <FolderPlus className="w-3.5 h-3.5" />
                    <span>Clone into {inferredName}/ &amp; Open</span>
                  </>
                )}
              </button>
            )}

            {offerSubfolderFallback && (
              <button
                type="button"
                onClick={() => handleClone(true)}
                disabled={cloning || !cloneUrl.trim()}
                className="w-full py-1.5 px-3 rounded bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 text-zinc-200 font-medium flex items-center justify-center gap-1.5 transition-colors"
              >
                <FolderPlus className="w-3.5 h-3.5 text-blue-400" />
                <span>Clone into {inferredName}/ &amp; Open</span>
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  const totalChanges = status.modified.length + status.untracked.length + status.staged.length;
  const browserUrl = status.remoteUrl ? toBrowserURL(status.remoteUrl) : null;

  return (
    <div className="w-full bg-workspace-bg border-r border-workspace-border flex flex-col h-full select-none">
      {/* Header */}
      <div className="flex items-center justify-between px-3 py-2 border-b border-workspace-border shrink-0">
        <div className="flex items-center gap-1.5 text-xs font-medium text-workspace-text min-w-0">
          <GitBranch className="w-3.5 h-3.5 text-orange-400 shrink-0" />
          <span className="truncate">{status.branch || 'main'}</span>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            onClick={handleRefreshAll}
            title="Refresh Git Status & History"
            className="p-1 hover:bg-workspace-surface rounded text-zinc-400 hover:text-zinc-200"
          >
            <RefreshCw className="w-3 h-3" />
          </button>
          <button onClick={onClose} className="text-xs text-zinc-500 hover:text-zinc-300">
            Close
          </button>
        </div>
      </div>

      {/* Remote URL Bar */}
      <div className="px-3 py-2 border-b border-workspace-border bg-zinc-950/40 shrink-0">
        {isEditingRemote ? (
          <div className="space-y-1.5">
            <input
              type="text"
              value={remoteDraft}
              onChange={(e) => setRemoteDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleSaveRemote();
                if (e.key === 'Escape') setIsEditingRemote(false);
              }}
              placeholder="https://github.com/user/repo.git"
              autoFocus
              className="w-full bg-workspace-surface border border-blue-500/60 rounded px-2 py-1 text-[11px] font-mono text-workspace-text focus:outline-none"
            />
            <div className="flex items-center justify-end gap-1.5">
              <button
                type="button"
                onClick={() => setIsEditingRemote(false)}
                className="px-2 py-0.5 rounded text-[11px] text-zinc-400 hover:text-zinc-200 hover:bg-zinc-800"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleSaveRemote}
                disabled={savingRemote || !remoteDraft.trim()}
                className="px-2.5 py-0.5 rounded text-[11px] bg-blue-600 hover:bg-blue-500 text-white font-medium disabled:opacity-50"
              >
                {savingRemote ? 'Saving...' : 'Save'}
              </button>
            </div>
          </div>
        ) : status.remoteUrl ? (
          <div className="flex items-center justify-between gap-1.5">
            <div className="flex items-center gap-1.5 min-w-0" title={status.remoteUrl}>
              <Link2 className="w-3 h-3 text-zinc-500 shrink-0" />
              <span className="font-mono text-[11px] text-zinc-300 truncate">
                {status.remoteUrl}
              </span>
            </div>
            <div className="flex items-center gap-0.5 shrink-0">
              <button
                type="button"
                onClick={handleCopyRemote}
                title="Copy Remote URL"
                className="p-1 rounded text-zinc-400 hover:text-zinc-200 hover:bg-zinc-800 transition-colors"
              >
                {copiedRemote ? (
                  <Check className="w-3 h-3 text-emerald-400" />
                ) : (
                  <Copy className="w-3 h-3" />
                )}
              </button>
              {browserUrl && (
                <button
                  type="button"
                  onClick={() => openURL(browserUrl)}
                  title="Open on GitHub"
                  className="p-1 rounded text-zinc-400 hover:text-zinc-200 hover:bg-zinc-800 transition-colors"
                >
                  <ExternalLink className="w-3 h-3" />
                </button>
              )}
              <button
                type="button"
                onClick={handleStartEditRemote}
                title="Edit Remote URL"
                className="p-1 rounded text-zinc-400 hover:text-zinc-200 hover:bg-zinc-800 transition-colors"
              >
                <Pencil className="w-3 h-3" />
              </button>
            </div>
          </div>
        ) : (
          <div className="flex items-center justify-between text-[11px]">
            <span className="text-zinc-500 flex items-center gap-1.5">
              <Link2 className="w-3 h-3" />
              <span>No remote configured</span>
            </span>
            <button
              type="button"
              onClick={handleStartEditRemote}
              className="text-blue-400 hover:underline font-medium"
            >
              Add Remote
            </button>
          </div>
        )}
      </div>

      {/* Sub-tabs: Changes | Graph */}
      <div className="flex border-b border-workspace-border bg-workspace-surface/20 shrink-0 text-xs">
        <button
          type="button"
          onClick={() => setActiveTab('changes')}
          className={`flex-1 py-2 px-3 flex items-center justify-center gap-1.5 font-medium border-b-2 transition-colors ${
            activeTab === 'changes'
              ? 'border-orange-500 text-zinc-100 bg-workspace-surface/40'
              : 'border-transparent text-zinc-400 hover:text-zinc-200'
          }`}
        >
          <FileDiff className="w-3.5 h-3.5" />
          <span>Changes</span>
          {totalChanges > 0 && (
            <span className="px-1.5 py-0 rounded-full bg-orange-500/20 text-orange-300 text-[10px] font-mono">
              {totalChanges}
            </span>
          )}
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('graph')}
          className={`flex-1 py-2 px-3 flex items-center justify-center gap-1.5 font-medium border-b-2 transition-colors ${
            activeTab === 'graph'
              ? 'border-orange-500 text-zinc-100 bg-workspace-surface/40'
              : 'border-transparent text-zinc-400 hover:text-zinc-200'
          }`}
        >
          <GitCommitHorizontal className="w-3.5 h-3.5" />
          <span>Graph</span>
        </button>
      </div>

      {activeTab === 'changes' ? (
        <>
          {/* Sync summary */}
          <div className="flex items-center justify-between px-4 py-2 border-b border-workspace-border bg-workspace-surface/30 text-xs text-zinc-400 shrink-0">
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
              disabled={loading || !status.remoteUrl}
              className="text-xs text-blue-400 hover:underline flex items-center gap-1 disabled:opacity-40"
            >
              Pull from Remote
            </button>
          </div>

          {/* Commit Box */}
          <div className="p-3 border-b border-workspace-border space-y-2 shrink-0">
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
                <span className="truncate" title={error}>{error}</span>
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
                disabled={loading || !message.trim() || totalChanges === 0 || !status.remoteUrl}
                className="flex-1 py-1.5 px-2 bg-orange-600 hover:bg-orange-500 disabled:opacity-50 rounded text-xs text-white font-medium transition-colors"
              >
                Commit &amp; Push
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
                  {status.staged.map((file) => (
                    <div key={`s-${file}`} className="flex items-center justify-between text-xs py-0.5 text-sky-400">
                      <span className="truncate font-mono text-[11px]">{file}</span>
                      <span className="text-[10px] font-semibold">S</span>
                    </div>
                  ))}
                  {status.modified.map((file) => (
                    <div key={`m-${file}`} className="flex items-center justify-between text-xs py-0.5 text-amber-400">
                      <span className="truncate font-mono text-[11px]">{file}</span>
                      <span className="text-[10px] font-semibold">M</span>
                    </div>
                  ))}
                  {status.untracked.map((file) => (
                    <div key={`u-${file}`} className="flex items-center justify-between text-xs py-0.5 text-emerald-400">
                      <span className="truncate font-mono text-[11px]">{file}</span>
                      <span className="text-[10px] font-semibold">U</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </>
      ) : (
        <GitGraphView
          history={history}
          loading={historyLoading}
          loadingMore={historyLoadingMore}
          error={historyError}
          onLoadMore={handleLoadMoreHistory}
        />
      )}
    </div>
  );
};
