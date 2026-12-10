import React, { useEffect, useState } from 'react';
import {
  X,
  Download,
  RefreshCw,
  CheckCircle2,
  AlertCircle,
  ExternalLink,
  Sparkles,
} from 'lucide-react';
import {
  UpdateInfo,
  UpdateProgress,
  installUpdate,
  onUpdateProgress,
  openURL,
} from '../../utils/api';

interface UpdateModalProps {
  isOpen: boolean;
  onClose: () => void;
  updateInfo: UpdateInfo | null;
  isChecking: boolean;
  error: string | null;
  onRecheck: () => void;
  onBeforeInstall: () => Promise<void>;
}

function formatMB(bytes: number): string {
  if (!bytes || bytes <= 0) return '0.0 MB';
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export const UpdateModal: React.FC<UpdateModalProps> = ({
  isOpen,
  onClose,
  updateInfo,
  isChecking,
  error,
  onRecheck,
  onBeforeInstall,
}) => {
  const [isDownloading, setIsDownloading] = useState(false);
  const [progress, setProgress] = useState<UpdateProgress | null>(null);
  const [installError, setInstallError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) {
      setInstallError(null);
      return;
    }
    const unsub = onUpdateProgress((p) => {
      setProgress(p);
    });
    return () => unsub();
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isDownloading) {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [isOpen, isDownloading, onClose]);

  if (!isOpen) return null;

  const handleInstall = async () => {
    if (!updateInfo?.downloadUrl || isDownloading) return;
    setIsDownloading(true);
    setInstallError(null);
    setProgress({ percent: 0, downloaded: 0, total: updateInfo.assetSize || 0 });

    try {
      await onBeforeInstall();
      await installUpdate(updateInfo.downloadUrl);
    } catch (err: any) {
      setInstallError(err?.message || String(err) || 'Failed to install update.');
      setIsDownloading(false);
    }
  };

  const activeError = installError || error;

  return (
    <div
      onClick={() => {
        if (!isDownloading) onClose();
      }}
      className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 z-50"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-zinc-900 border border-zinc-700 w-full max-w-lg rounded-xl shadow-2xl overflow-hidden flex flex-col max-h-[85vh]"
      >
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-zinc-800 bg-zinc-950/60">
          <div className="flex items-center gap-2 text-zinc-100 font-semibold text-sm">
            <Sparkles className="w-4 h-4 text-blue-400" />
            <span>Software Update</span>
          </div>
          <button
            onClick={onClose}
            disabled={isDownloading}
            className="p-1 rounded-md text-zinc-400 hover:text-zinc-200 hover:bg-zinc-800 transition-colors disabled:opacity-40"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto space-y-4 text-xs text-zinc-300">
          {isChecking && (
            <div className="flex flex-col items-center justify-center py-8 gap-3 text-zinc-400">
              <RefreshCw className="w-6 h-6 text-blue-400 animate-spin" />
              <span>Checking GitHub Releases for updates...</span>
            </div>
          )}

          {!isChecking && activeError && (
            <div className="rounded-lg border border-red-500/30 bg-red-500/10 p-4 space-y-2">
              <div className="flex items-center gap-2 text-red-400 font-medium">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{installError ? 'Update Install Failed' : 'Update Check Failed'}</span>
              </div>
              <p className="text-zinc-300 leading-relaxed break-words">{activeError}</p>
            </div>
          )}

          {!isChecking && !activeError && updateInfo && !updateInfo.updateAvailable && (
            <div className="flex flex-col items-center justify-center py-6 gap-2 text-center">
              <CheckCircle2 className="w-8 h-8 text-emerald-400" />
              <div className="text-sm font-semibold text-zinc-100">You&apos;re up to date!</div>
              <div className="text-zinc-400">
                AGY Markdown Editor{' '}
                <span className="font-mono text-zinc-200">v{updateInfo.currentVersion}</span> is
                the latest version.
              </div>
            </div>
          )}

          {!isChecking && !activeError && updateInfo && updateInfo.updateAvailable && (
            <div className="space-y-4">
              <div className="flex items-center justify-between bg-zinc-950/60 border border-zinc-800 rounded-lg px-4 py-3">
                <div>
                  <div className="text-zinc-400 text-[11px]">New version available</div>
                  <div className="text-sm font-semibold text-zinc-100 mt-0.5 flex items-center gap-2">
                    <span className="font-mono text-zinc-400">v{updateInfo.currentVersion}</span>
                    <span className="text-zinc-600">&rarr;</span>
                    <span className="font-mono text-emerald-400">v{updateInfo.latestVersion}</span>
                  </div>
                </div>
                {updateInfo.assetSize > 0 && (
                  <div className="text-right">
                    <div className="text-zinc-500 text-[11px]">Download size</div>
                    <div className="font-mono text-zinc-300">{formatMB(updateInfo.assetSize)}</div>
                  </div>
                )}
              </div>

              {updateInfo.releaseNotes && (
                <div className="space-y-1.5">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                    Release Notes
                  </div>
                  <pre className="whitespace-pre-wrap font-sans text-xs text-zinc-300 bg-zinc-950/60 border border-zinc-800 rounded-lg p-3 max-h-52 overflow-y-auto leading-relaxed">
                    {updateInfo.releaseNotes}
                  </pre>
                </div>
              )}

              {isDownloading && (
                <div className="space-y-2 bg-zinc-950/60 border border-blue-500/30 rounded-lg p-3">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-blue-400 font-medium">
                      {progress && progress.percent >= 100
                        ? 'Installing & restarting...'
                        : 'Downloading update...'}
                    </span>
                    <span className="font-mono text-zinc-400">
                      {progress
                        ? `${progress.percent}% (${formatMB(progress.downloaded)}${
                            progress.total > 0 ? ` / ${formatMB(progress.total)}` : ''
                          })`
                        : 'Starting...'}
                    </span>
                  </div>
                  <div className="w-full h-2 bg-zinc-800 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-blue-500 transition-all duration-150"
                      style={{ width: `${Math.min(100, Math.max(0, progress?.percent || 0))}%` }}
                    />
                  </div>
                </div>
              )}

              {!updateInfo.downloadUrl && (
                <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-amber-300">
                  No prebuilt binary was found for this platform in the release. You can download
                  it manually from GitHub.
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between px-5 py-3 border-t border-zinc-800 bg-zinc-950/60">
          <div>
            {updateInfo?.releaseUrl && (
              <button
                onClick={() => openURL(updateInfo.releaseUrl)}
                disabled={isDownloading}
                className="flex items-center gap-1.5 text-xs text-zinc-400 hover:text-zinc-200 transition-colors disabled:opacity-40"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>Open on GitHub</span>
              </button>
            )}
          </div>

          <div className="flex items-center gap-2">
            {!isDownloading && !isChecking && (!updateInfo?.updateAvailable || activeError) && (
              <button
                onClick={onRecheck}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-xs font-medium transition-colors"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Check Again</span>
              </button>
            )}

            {!isDownloading && !isChecking && updateInfo?.updateAvailable && updateInfo.downloadUrl && (
              <button
                onClick={handleInstall}
                className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold transition-colors shadow-lg shadow-blue-900/20"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download &amp; Restart</span>
              </button>
            )}

            <button
              onClick={onClose}
              disabled={isDownloading}
              className="px-3 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-300 text-xs font-medium transition-colors disabled:opacity-40"
            >
              Close
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
