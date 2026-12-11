import React, { useEffect } from 'react';
import { X, ExternalLink, Sparkles } from 'lucide-react';
import { openURL } from '../../utils/api';

interface AboutModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const AboutModal: React.FC<AboutModalProps> = ({ isOpen, onClose }) => {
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

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 z-50 animate-in fade-in duration-100"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-zinc-900 border border-zinc-700 w-full max-w-md rounded-2xl shadow-2xl overflow-hidden flex flex-col"
      >
        {/* Header */}
        <div className="relative bg-gradient-to-br from-blue-600/20 via-purple-600/10 to-transparent p-6 text-center border-b border-zinc-800">
          <button
            onClick={onClose}
            className="absolute top-4 right-4 p-1 rounded-md text-zinc-400 hover:text-zinc-200 hover:bg-zinc-800 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>

          <div className="w-14 h-14 mx-auto mb-3 rounded-2xl bg-zinc-800 border border-zinc-700 flex items-center justify-center shadow-lg">
            <Sparkles className="w-7 h-7 text-blue-400" />
          </div>

          <h2 className="text-xl font-bold text-white tracking-tight">AGY Markdown Editor</h2>
          <div className="inline-block mt-1 px-2.5 py-0.5 rounded-full bg-blue-500/20 text-blue-400 border border-blue-500/30 text-xs font-mono font-medium">
            v0.11.2
          </div>
        </div>

        {/* Content */}
        <div className="p-6 space-y-4 text-xs text-zinc-300">
          <p className="text-zinc-300 leading-relaxed text-center">
            A fast, cross-platform standalone desktop Markdown editor with tabs, fuzzy search, WYSIWYG editing, YAML frontmatter card, and Git version control.
          </p>

          <div className="bg-zinc-950/60 border border-zinc-800/80 rounded-xl p-3.5 space-y-2 font-mono text-[11px]">
            <div className="flex justify-between py-0.5 border-b border-zinc-800/60">
              <span className="text-zinc-500">Framework:</span>
              <span className="text-zinc-200">Wails v2 + Go + WebKitGTK / WebView2</span>
            </div>
            <div className="flex justify-between py-0.5 border-b border-zinc-800/60">
              <span className="text-zinc-500">Frontend:</span>
              <span className="text-zinc-200">React 19 + TipTap + Tailwind CSS</span>
            </div>
            <div className="flex justify-between py-0.5 border-b border-zinc-800/60">
              <span className="text-zinc-500">Architecture:</span>
              <span className="text-zinc-200">Pure Standalone Desktop (0 Sockets)</span>
            </div>
            <div className="flex justify-between py-0.5">
              <span className="text-zinc-500">Author:</span>
              <span className="text-zinc-200">Sascha</span>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="px-6 py-4 bg-zinc-950/60 border-t border-zinc-800 flex items-center justify-between">
          <button
            onClick={() => openURL('https://github.com/sasch/agy-md-editor')}
            className="flex items-center gap-1.5 text-xs text-blue-400 hover:text-blue-300 hover:underline transition-colors"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            <span>GitHub Repository</span>
          </button>

          <button
            onClick={onClose}
            className="px-4 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-xs font-medium transition-colors"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};
