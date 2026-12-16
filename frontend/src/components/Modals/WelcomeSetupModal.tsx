import React, { useState, useEffect, useRef } from 'react';
import {
  FolderOpen,
  FolderPlus,
  GitBranch,
  X,
  ArrowLeft,
  ArrowRight,
  FolderSearch,
  AlertCircle,
  AlertTriangle,
  Clock,
  Loader2,
  FileText,
  BookOpen,
} from 'lucide-react';
import {
  switchWorkspace,
  selectDirectoryDialog,
  createWorkspaceFolder,
  cloneWorkspaceRepo,
} from '../../utils/api';

type SetupStep = 'choose' | 'open' | 'create' | 'clone';

export interface WorkspaceSetupResult {
  workspacePath: string;
  openFile?: string;
}

interface WelcomeSetupModalProps {
  isOpen: boolean;
  defaultBrowseDir: string;
  missingLastWorkspace?: string;
  validRecent?: string[];
  onClose: () => void;
  onOpenUserGuide?: () => void;
  onCompleted: (result: WorkspaceSetupResult) => void;
}

function deriveRepoFolderName(repoUrl: string): string {
  const trimmed = repoUrl.trim().replace(/[?#].*$/, '').replace(/\/+$/, '');
  if (!trimmed) return 'repository';
  // Strip common GitHub/GitLab browser path suffixes like /tree/main
  let cleaned = trimmed;
  try {
    if (cleaned.startsWith('http://') || cleaned.startsWith('https://')) {
      const u = new URL(cleaned);
      const parts = u.pathname.replace(/^\/+|\/+$/g, '').split('/');
      if (parts.length >= 2 && parts[1]) {
        return parts[1].replace(/\.git$/i, '') || 'repository';
      }
    }
  } catch {
    // Fall through to simple split
  }
  cleaned = cleaned.replace(/\.git$/i, '');
  const segments = cleaned.split(/[/:]/).filter(Boolean);
  const last = segments[segments.length - 1];
  return last && last !== '.' && last !== '..' ? last : 'repository';
}

function joinPreviewPath(parent: string, child: string): string {
  const cleanParent = parent.trim().replace(/[/\\]+$/, '');
  const cleanChild = child.trim();
  if (!cleanParent) return cleanChild;
  if (!cleanChild) return cleanParent;
  const sep = cleanParent.includes('\\') && !cleanParent.includes('/') ? '\\' : '/';
  return `${cleanParent}${sep}${cleanChild}`;
}

export const WelcomeSetupModal: React.FC<WelcomeSetupModalProps> = ({
  isOpen,
  defaultBrowseDir,
  missingLastWorkspace,
  validRecent = [],
  onClose,
  onOpenUserGuide,
  onCompleted,
}) => {
  const [step, setStep] = useState<SetupStep>('choose');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  // Open existing folder state
  const [existingPath, setExistingPath] = useState('');

  // Create new folder state
  const [createParent, setCreateParent] = useState(defaultBrowseDir || '');
  const [createName, setCreateName] = useState('Notes');
  const [createWelcomeNote, setCreateWelcomeNote] = useState(true);

  // Clone Git repository state
  const [repoUrl, setRepoUrl] = useState('');
  const [cloneParent, setCloneParent] = useState(defaultBrowseDir || '');
  const [cloneFolderName, setCloneFolderName] = useState('');

  const openInputRef = useRef<HTMLInputElement>(null);
  const createNameInputRef = useRef<HTMLInputElement>(null);
  const repoUrlInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isOpen) {
      setStep('choose');
      setLoading(false);
      setError('');
      setExistingPath('');
      setCreateParent(defaultBrowseDir || '');
      setCreateName('Notes');
      setCreateWelcomeNote(true);
      setRepoUrl('');
      setCloneParent(defaultBrowseDir || '');
      setCloneFolderName('');
    }
  }, [isOpen, defaultBrowseDir]);

  useEffect(() => {
    if (!isOpen) return;
    if (step === 'open') {
      setTimeout(() => openInputRef.current?.focus(), 40);
    } else if (step === 'create') {
      setTimeout(() => {
        createNameInputRef.current?.focus();
        createNameInputRef.current?.select();
      }, 40);
    } else if (step === 'clone') {
      setTimeout(() => repoUrlInputRef.current?.focus(), 40);
    }
  }, [isOpen, step]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !loading) {
        e.preventDefault();
        e.stopPropagation();
        if (step !== 'choose') {
          setError('');
          setStep('choose');
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [isOpen, step, loading, onClose]);

  if (!isOpen) return null;

  const extractError = (err: unknown, fallback: string) => {
    if (err instanceof Error && err.message) return err.message;
    if (typeof err === 'string' && err.trim()) return err;
    return fallback;
  };

  const handleOpenExisting = async (targetPath: string) => {
    const clean = targetPath.trim();
    if (!clean || loading) return;
    setLoading(true);
    setError('');
    try {
      const switched = await switchWorkspace(clean);
      onCompleted({ workspacePath: switched });
    } catch (err) {
      setError(extractError(err, 'Could not open that folder.'));
    } finally {
      setLoading(false);
    }
  };

  const handleBrowseExisting = async () => {
    if (loading) return;
    setError('');
    try {
      const selected = await selectDirectoryDialog('Choose Existing Workspace Folder', defaultBrowseDir);
      if (selected) {
        setExistingPath(selected);
        await handleOpenExisting(selected);
      }
    } catch (err) {
      setError(extractError(err, 'Could not open the folder picker.'));
    }
  };

  const handleBrowseParent = async (target: 'create' | 'clone') => {
    if (loading) return;
    setError('');
    const current = target === 'create' ? createParent : cloneParent;
    try {
      const selected = await selectDirectoryDialog(
        target === 'create' ? 'Choose Parent Folder for New Workspace' : 'Choose Destination Folder for Clone',
        current || defaultBrowseDir
      );
      if (selected) {
        if (target === 'create') {
          setCreateParent(selected);
        } else {
          setCloneParent(selected);
        }
      }
    } catch (err) {
      setError(extractError(err, 'Could not open the folder picker.'));
    }
  };

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loading) return;
    if (!createParent.trim()) {
      setError('Choose a parent directory first.');
      return;
    }
    if (!createName.trim()) {
      setError('Enter a name for the new workspace folder.');
      return;
    }
    setLoading(true);
    setError('');
    try {
      const createdPath = await createWorkspaceFolder(
        createParent.trim(),
        createName.trim(),
        createWelcomeNote
      );
      onCompleted({
        workspacePath: createdPath,
        openFile: createWelcomeNote ? 'Welcome.md' : undefined,
      });
    } catch (err) {
      setError(extractError(err, 'Failed to create workspace folder.'));
    } finally {
      setLoading(false);
    }
  };

  const handleCloneSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loading) return;
    if (!repoUrl.trim()) {
      setError('Enter a Git repository URL.');
      return;
    }
    if (!cloneParent.trim()) {
      setError('Choose a destination parent folder.');
      return;
    }
    setLoading(true);
    setError('');
    try {
      const clonedPath = await cloneWorkspaceRepo(
        repoUrl.trim(),
        cloneParent.trim(),
        cloneFolderName.trim()
      );
      onCompleted({ workspacePath: clonedPath });
    } catch (err) {
      setError(extractError(err, 'Failed to clone repository.'));
    } finally {
      setLoading(false);
    }
  };

  const derivedCloneName = deriveRepoFolderName(repoUrl);
  const effectiveCloneName = cloneFolderName.trim() || derivedCloneName;
  const createPreview = joinPreviewPath(createParent, createName);
  const clonePreview = joinPreviewPath(cloneParent, effectiveCloneName);

  return (
    <div
      onClick={() => !loading && onClose()}
      className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4 select-none"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg max-h-[88vh] bg-zinc-900 border border-zinc-700 rounded-xl shadow-2xl overflow-hidden flex flex-col"
      >
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-zinc-800 bg-zinc-950/60 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            {step !== 'choose' && (
              <button
                type="button"
                disabled={loading}
                onClick={() => {
                  setError('');
                  setStep('choose');
                }}
                title="Back to setup options"
                className="p-1 -ml-1 rounded-md text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800 transition-colors cursor-pointer disabled:opacity-40"
              >
                <ArrowLeft className="w-4 h-4" />
              </button>
            )}
            <div className="w-7 h-7 rounded-lg bg-blue-500/15 border border-blue-500/30 flex items-center justify-center shrink-0">
              <img src="/logo.svg" alt="AGY" className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-semibold text-zinc-100 truncate">
                {step === 'choose' &&
                  (missingLastWorkspace ? 'Workspace Not Found' : 'Set Up Your First Workspace')}
                {step === 'open' && 'Open Existing Folder'}
                {step === 'create' && 'Create New Workspace'}
                {step === 'clone' && 'Clone Git Repository'}
              </h2>
              <p className="text-[11px] text-zinc-400 truncate">
                {step === 'choose' && 'Choose where AGY Markdown Editor stores your notes and diagrams.'}
                {step === 'open' && 'Pick an existing notes folder or Obsidian vault on your computer.'}
                {step === 'create' && 'Create a fresh folder for your Markdown notes and assets.'}
                {step === 'clone' && 'Download a Git repository and open it as your workspace.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={loading}
            onClick={onClose}
            title="Skip for now (Esc)"
            className="p-1 rounded-md text-zinc-400 hover:text-zinc-200 hover:bg-zinc-800 transition-colors cursor-pointer disabled:opacity-40 shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto space-y-4">
          {step === 'choose' && (
            <>
              {missingLastWorkspace && (
                <div className="flex items-start gap-2.5 p-3 rounded-lg bg-amber-500/10 border border-amber-500/30 text-xs text-amber-200">
                  <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                  <div className="min-w-0">
                    <div className="font-medium text-amber-300">Previous workspace unavailable</div>
                    <p className="text-[11px] text-amber-200/80 mt-0.5 break-all">
                      Could not find <span className="font-mono">{missingLastWorkspace}</span>. It may
                      have been moved, renamed, or unmounted.
                    </p>
                  </div>
                </div>
              )}

              <div className="space-y-2.5">
                <button
                  type="button"
                  onClick={() => {
                    setError('');
                    setStep('open');
                  }}
                  className="w-full text-left p-3.5 rounded-lg bg-zinc-950/60 hover:bg-zinc-800/80 border border-zinc-800 hover:border-blue-500/50 transition-all flex items-center gap-3.5 group cursor-pointer"
                >
                  <div className="w-9 h-9 rounded-lg bg-blue-500/15 border border-blue-500/30 flex items-center justify-center shrink-0 text-blue-400">
                    <FolderOpen className="w-4 h-4" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="text-xs font-semibold text-zinc-100">Open Existing Folder</div>
                    <div className="text-[11px] text-zinc-400 mt-0.5">
                      Select a folder you already use for Markdown notes or an existing vault.
                    </div>
                  </div>
                  <ArrowRight className="w-4 h-4 text-zinc-500 group-hover:text-blue-400 group-hover:translate-x-0.5 transition-all shrink-0" />
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setError('');
                    setStep('create');
                  }}
                  className="w-full text-left p-3.5 rounded-lg bg-zinc-950/60 hover:bg-zinc-800/80 border border-zinc-800 hover:border-emerald-500/50 transition-all flex items-center gap-3.5 group cursor-pointer"
                >
                  <div className="w-9 h-9 rounded-lg bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center shrink-0 text-emerald-400">
                    <FolderPlus className="w-4 h-4" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="text-xs font-semibold text-zinc-100">Create New Workspace Folder</div>
                    <div className="text-[11px] text-zinc-400 mt-0.5">
                      Pick a location, name your folder, and optionally start with a Welcome note.
                    </div>
                  </div>
                  <ArrowRight className="w-4 h-4 text-zinc-500 group-hover:text-emerald-400 group-hover:translate-x-0.5 transition-all shrink-0" />
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setError('');
                    setStep('clone');
                  }}
                  className="w-full text-left p-3.5 rounded-lg bg-zinc-950/60 hover:bg-zinc-800/80 border border-zinc-800 hover:border-orange-500/50 transition-all flex items-center gap-3.5 group cursor-pointer"
                >
                  <div className="w-9 h-9 rounded-lg bg-orange-500/15 border border-orange-500/30 flex items-center justify-center shrink-0 text-orange-400">
                    <GitBranch className="w-4 h-4" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="text-xs font-semibold text-zinc-100">Clone Git Repository</div>
                    <div className="text-[11px] text-zinc-400 mt-0.5">
                      Clone an existing Git repo (HTTPS or SSH) into a local folder and open it.
                    </div>
                  </div>
                  <ArrowRight className="w-4 h-4 text-zinc-500 group-hover:text-orange-400 group-hover:translate-x-0.5 transition-all shrink-0" />
                </button>
              </div>

              {validRecent.length > 0 && (
                <div className="pt-2 border-t border-zinc-800">
                  <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-zinc-500 mb-2">
                    <Clock className="w-3.5 h-3.5" />
                    <span>Available Recent Workspaces</span>
                  </div>
                  <div className="space-y-1 max-h-36 overflow-y-auto">
                    {validRecent.map((rec) => (
                      <button
                        key={rec}
                        type="button"
                        disabled={loading}
                        onClick={() => handleOpenExisting(rec)}
                        className="w-full flex items-center justify-between px-3 py-2 rounded-lg bg-zinc-950/60 hover:bg-zinc-800 text-xs text-zinc-300 border border-zinc-800/80 hover:border-zinc-700 transition-colors cursor-pointer text-left"
                      >
                        <span className="font-mono truncate mr-2">{rec}</span>
                        <span className="text-[10px] text-blue-400 shrink-0">Open &rarr;</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}

          {step === 'open' && (
            <div className="space-y-4">
              <div className="p-4 rounded-lg bg-zinc-950/60 border border-zinc-800 flex flex-col items-center text-center gap-2.5">
                <FolderSearch className="w-7 h-7 text-blue-400" />
                <div className="text-xs text-zinc-300">
                  Use your system folder picker to choose where your notes live.
                </div>
                <button
                  type="button"
                  disabled={loading}
                  onClick={handleBrowseExisting}
                  className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white text-xs font-medium flex items-center gap-2 transition-colors cursor-pointer"
                >
                  {loading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <FolderOpen className="w-3.5 h-3.5" />}
                  <span>Browse for Folder...</span>
                </button>
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  handleOpenExisting(existingPath);
                }}
                className="space-y-2"
              >
                <label className="block text-[11px] font-medium text-zinc-400">
                  Or enter a folder path directly
                </label>
                <div className="flex items-center gap-2">
                  <input
                    ref={openInputRef}
                    type="text"
                    value={existingPath}
                    onChange={(e) => setExistingPath(e.target.value)}
                    placeholder={defaultBrowseDir || '~/Documents/Notes'}
                    disabled={loading}
                    className="flex-1 bg-zinc-950 border border-zinc-700 rounded-lg px-3 py-2 text-xs text-zinc-100 font-mono focus:outline-none focus:border-blue-500"
                  />
                  <button
                    type="submit"
                    disabled={loading || !existingPath.trim()}
                    className="px-3.5 py-2 rounded-lg bg-zinc-800 hover:bg-zinc-700 disabled:opacity-40 text-zinc-100 text-xs font-medium border border-zinc-700 flex items-center gap-1.5 transition-colors cursor-pointer shrink-0"
                  >
                    <span>Open</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </form>
            </div>
          )}

          {step === 'create' && (
            <form onSubmit={handleCreateSubmit} className="space-y-4">
              <div className="space-y-1.5">
                <label className="block text-[11px] font-medium text-zinc-300">
                  Parent Location
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={createParent}
                    onChange={(e) => setCreateParent(e.target.value)}
                    placeholder="~/Documents"
                    disabled={loading}
                    className="flex-1 bg-zinc-950 border border-zinc-700 rounded-lg px-3 py-2 text-xs text-zinc-100 font-mono focus:outline-none focus:border-emerald-500"
                  />
                  <button
                    type="button"
                    disabled={loading}
                    onClick={() => handleBrowseParent('create')}
                    className="px-3 py-2 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-xs font-medium border border-zinc-700 flex items-center gap-1.5 transition-colors cursor-pointer shrink-0"
                  >
                    <FolderSearch className="w-3.5 h-3.5 text-emerald-400" />
                    <span>Browse...</span>
                  </button>
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="block text-[11px] font-medium text-zinc-300">
                  New Workspace Folder Name
                </label>
                <input
                  ref={createNameInputRef}
                  type="text"
                  value={createName}
                  onChange={(e) => setCreateName(e.target.value)}
                  placeholder="Notes"
                  disabled={loading}
                  className="w-full bg-zinc-950 border border-zinc-700 rounded-lg px-3 py-2 text-xs text-zinc-100 focus:outline-none focus:border-emerald-500"
                />
              </div>

              {createPreview && (
                <div className="px-3 py-2 rounded-lg bg-zinc-950/70 border border-zinc-800 text-[11px] text-zinc-400">
                  <span className="text-zinc-500">Will create: </span>
                  <span className="font-mono text-zinc-200 break-all">{createPreview}</span>
                </div>
              )}

              <label className="flex items-start gap-2.5 p-3 rounded-lg bg-zinc-950/50 border border-zinc-800 cursor-pointer hover:border-zinc-700 transition-colors">
                <input
                  type="checkbox"
                  checked={createWelcomeNote}
                  onChange={(e) => setCreateWelcomeNote(e.target.checked)}
                  disabled={loading}
                  className="mt-0.5 w-3.5 h-3.5 rounded bg-zinc-800 border-zinc-600 text-emerald-500 focus:ring-0 cursor-pointer"
                />
                <div className="text-xs">
                  <div className="font-medium text-zinc-200 flex items-center gap-1.5">
                    <FileText className="w-3.5 h-3.5 text-emerald-400" />
                    <span>Create starter Welcome.md note</span>
                  </div>
                  <div className="text-[11px] text-zinc-400 mt-0.5">
                    Adds a quick-reference note with shortcuts and features and opens it right away.
                  </div>
                </div>
              </label>

              <div className="flex justify-end pt-1">
                <button
                  type="submit"
                  disabled={loading || !createParent.trim() || !createName.trim()}
                  className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-medium flex items-center gap-2 transition-colors cursor-pointer"
                >
                  {loading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <FolderPlus className="w-3.5 h-3.5" />}
                  <span>{loading ? 'Creating...' : 'Create & Open Workspace'}</span>
                </button>
              </div>
            </form>
          )}

          {step === 'clone' && (
            <form onSubmit={handleCloneSubmit} className="space-y-4">
              <div className="space-y-1.5">
                <label className="block text-[11px] font-medium text-zinc-300">
                  Git Repository URL
                </label>
                <input
                  ref={repoUrlInputRef}
                  type="text"
                  value={repoUrl}
                  onChange={(e) => setRepoUrl(e.target.value)}
                  placeholder="https://github.com/username/notes.git"
                  disabled={loading}
                  className="w-full bg-zinc-950 border border-zinc-700 rounded-lg px-3 py-2 text-xs text-zinc-100 font-mono focus:outline-none focus:border-orange-500"
                />
              </div>

              <div className="space-y-1.5">
                <label className="block text-[11px] font-medium text-zinc-300">
                  Destination Parent Folder
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={cloneParent}
                    onChange={(e) => setCloneParent(e.target.value)}
                    placeholder="~/Documents"
                    disabled={loading}
                    className="flex-1 bg-zinc-950 border border-zinc-700 rounded-lg px-3 py-2 text-xs text-zinc-100 font-mono focus:outline-none focus:border-orange-500"
                  />
                  <button
                    type="button"
                    disabled={loading}
                    onClick={() => handleBrowseParent('clone')}
                    className="px-3 py-2 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-xs font-medium border border-zinc-700 flex items-center gap-1.5 transition-colors cursor-pointer shrink-0"
                  >
                    <FolderSearch className="w-3.5 h-3.5 text-orange-400" />
                    <span>Browse...</span>
                  </button>
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="block text-[11px] font-medium text-zinc-300">
                  Folder Name <span className="text-zinc-500 font-normal">(optional)</span>
                </label>
                <input
                  type="text"
                  value={cloneFolderName}
                  onChange={(e) => setCloneFolderName(e.target.value)}
                  placeholder={derivedCloneName}
                  disabled={loading}
                  className="w-full bg-zinc-950 border border-zinc-700 rounded-lg px-3 py-2 text-xs text-zinc-100 font-mono focus:outline-none focus:border-orange-500"
                />
              </div>

              {cloneParent.trim() && repoUrl.trim() && (
                <div className="px-3 py-2 rounded-lg bg-zinc-950/70 border border-zinc-800 text-[11px] text-zinc-400">
                  <span className="text-zinc-500">Will clone into: </span>
                  <span className="font-mono text-zinc-200 break-all">{clonePreview}</span>
                </div>
              )}

              <div className="flex justify-end pt-1">
                <button
                  type="submit"
                  disabled={loading || !repoUrl.trim() || !cloneParent.trim()}
                  className="px-4 py-2 rounded-lg bg-orange-600 hover:bg-orange-500 disabled:opacity-50 text-white text-xs font-medium flex items-center gap-2 transition-colors cursor-pointer"
                >
                  {loading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <GitBranch className="w-3.5 h-3.5" />}
                  <span>{loading ? 'Cloning repository...' : 'Clone & Open Workspace'}</span>
                </button>
              </div>
            </form>
          )}

          {error && (
            <div className="flex items-start gap-2 p-2.5 rounded-lg bg-red-500/10 border border-red-500/30 text-xs text-red-300">
              <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
              <span className="break-words">{error}</span>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between px-5 py-3 border-t border-zinc-800 bg-zinc-950/50 text-[11px] text-zinc-500 shrink-0 gap-2">
          {onOpenUserGuide ? (
            <button
              type="button"
              disabled={loading}
              onClick={onOpenUserGuide}
              className="flex items-center gap-1.5 text-blue-400 hover:text-blue-300 font-medium px-2 py-1 -ml-2 rounded hover:bg-blue-500/10 transition-colors cursor-pointer disabled:opacity-40"
            >
              <BookOpen className="w-3.5 h-3.5" />
              <span>Read User Guide</span>
            </button>
          ) : (
            <span>You can switch workspaces anytime from the top bar.</span>
          )}
          <button
            type="button"
            disabled={loading}
            onClick={onClose}
            className="text-zinc-400 hover:text-zinc-200 font-medium px-2 py-1 rounded hover:bg-zinc-800 transition-colors cursor-pointer disabled:opacity-40"
          >
            Skip for now
          </button>
        </div>
      </div>
    </div>
  );
};
