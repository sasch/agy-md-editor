import React, { useState } from 'react';
import { executeAgent } from '../../utils/api';
import { Sparkles, Send, X, Copy, Check, CornerDownLeft, Loader2 } from 'lucide-react';

interface AgentDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  activeFilePath?: string;
  selectedText?: string;
  onInsertText: (text: string) => void;
}

export const AgentDrawer: React.FC<AgentDrawerProps> = ({
  isOpen,
  onClose,
  activeFilePath,
  selectedText,
  onInsertText,
}) => {
  const [prompt, setPrompt] = useState('');
  const [target, setTarget] = useState<'claude' | 'antigravity'>('claude');
  const [loading, setLoading] = useState(false);
  const [output, setOutput] = useState('');
  const [copied, setCopied] = useState(false);

  if (!isOpen) return null;

  const handleSubmit = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!prompt.trim() || loading) return;

    setLoading(true);
    try {
      const res = await executeAgent({
        prompt,
        filePath: activeFilePath,
        selection: selectedText,
        target,
      });
      setOutput(res);
    } catch (err: any) {
      setOutput(`Error: ${err.message || 'Execution failed'}`);
    } finally {
      setLoading(false);
    }
  };

  const handleCopy = () => {
    navigator.clipboard.writeText(output);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="w-96 bg-workspace-surface border-l border-workspace-border flex flex-col h-full shrink-0 select-none shadow-xl">
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-2.5 border-b border-workspace-border">
        <div className="flex items-center gap-2 text-purple-400 font-medium text-xs">
          <Sparkles className="w-4 h-4" />
          <span>AI Assistant & Agent CLI</span>
        </div>
        <button
          onClick={onClose}
          className="text-zinc-500 hover:text-zinc-300 p-1 rounded"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Target Selector */}
      <div className="flex items-center px-4 py-2 border-b border-workspace-border bg-workspace-bg/40 gap-2 text-xs">
        <span className="text-zinc-500">Target:</span>
        <button
          onClick={() => setTarget('claude')}
          className={`px-2 py-0.5 rounded text-xs transition-colors ${
            target === 'claude'
              ? 'bg-purple-600 text-white font-medium'
              : 'text-zinc-400 hover:bg-workspace-border'
          }`}
        >
          Claude CLI
        </button>
        <button
          onClick={() => setTarget('antigravity')}
          className={`px-2 py-0.5 rounded text-xs transition-colors ${
            target === 'antigravity'
              ? 'bg-blue-600 text-white font-medium'
              : 'text-zinc-400 hover:bg-workspace-border'
          }`}
        >
          Antigravity
        </button>
      </div>

      {/* Context Badge */}
      {activeFilePath && (
        <div className="px-4 py-1.5 bg-zinc-900/50 border-b border-workspace-border text-[11px] text-zinc-400 truncate">
          Active file: <span className="font-mono text-zinc-300">{activeFilePath}</span>
          {selectedText && (
            <span className="ml-2 text-purple-400">({selectedText.length} chars selected)</span>
          )}
        </div>
      )}

      {/* Output Console */}
      <div className="flex-1 p-4 overflow-y-auto font-mono text-xs text-zinc-300 whitespace-pre-wrap select-text">
        {loading && (
          <div className="flex items-center justify-center h-full text-purple-400 gap-2">
            <Loader2 className="w-4 h-4 animate-spin" />
            <span>Waiting for {target === 'claude' ? 'Claude CLI' : 'Antigravity'}...</span>
          </div>
        )}
        {!loading && !output && (
          <div className="text-zinc-500 text-center mt-12 text-xs">
            Ask {target === 'claude' ? 'Claude CLI' : 'Antigravity'} to summarize, rewrite, or brainstorm ideas for your active markdown file.
          </div>
        )}
        {!loading && output && <div>{output}</div>}
      </div>

      {/* Action Buttons for Output */}
      {output && !loading && (
        <div className="flex items-center gap-2 px-4 py-2 border-t border-workspace-border bg-workspace-bg/50">
          <button
            onClick={handleCopy}
            className="flex items-center gap-1 px-2.5 py-1 rounded bg-workspace-surface hover:bg-workspace-border text-xs text-zinc-300"
          >
            {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
            <span>{copied ? 'Copied' : 'Copy'}</span>
          </button>
          <button
            onClick={() => onInsertText(output)}
            className="flex items-center gap-1 px-2.5 py-1 rounded bg-purple-600 hover:bg-purple-500 text-xs text-white"
          >
            <CornerDownLeft className="w-3.5 h-3.5" />
            <span>Insert into Note</span>
          </button>
        </div>
      )}

      {/* Input Prompt Box */}
      <form onSubmit={handleSubmit} className="p-3 border-t border-workspace-border bg-workspace-bg">
        <div className="flex items-end gap-2 bg-workspace-surface border border-workspace-border rounded-lg p-2">
          <textarea
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                handleSubmit();
              }
            }}
            placeholder={`Ask ${target === 'claude' ? 'Claude' : 'Antigravity'}... (Enter to run)`}
            rows={2}
            className="w-full bg-transparent text-xs text-workspace-text focus:outline-none resize-none placeholder:text-zinc-500"
          />
          <button
            type="submit"
            disabled={loading || !prompt.trim()}
            className="p-1.5 rounded-md bg-purple-600 text-white disabled:opacity-50 hover:bg-purple-500 shrink-0 transition-opacity"
          >
            <Send className="w-3.5 h-3.5" />
          </button>
        </div>
      </form>
    </div>
  );
};
