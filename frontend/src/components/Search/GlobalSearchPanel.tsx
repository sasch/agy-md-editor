import React, { useState } from 'react';
import { SearchResult } from '../../types/workspace';
import { searchWorkspace } from '../../utils/api';
import { Search, Loader2, FileText } from 'lucide-react';

interface GlobalSearchPanelProps {
  hasWorkspace?: boolean;
  onSetupWorkspace?: () => void;
  onOpenFile: (path: string, line?: number) => void;
  onClose: () => void;
}

export const GlobalSearchPanel: React.FC<GlobalSearchPanelProps> = ({
  hasWorkspace = true,
  onSetupWorkspace,
  onOpenFile,
  onClose,
}) => {
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const [results, setResults] = useState<SearchResult[]>([]);
  const [hasSearched, setHasSearched] = useState(false);

  const handleSearch = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!query.trim()) return;

    setLoading(true);
    setHasSearched(true);
    try {
      const data = await searchWorkspace(query);
      setResults(Array.isArray(data) ? data : []);
    } catch (err) {
      console.error(err);
      setResults([]);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex flex-col h-full bg-workspace-bg border-r border-workspace-border select-none w-full">
      <div className="flex items-center justify-between px-3 py-2 border-b border-workspace-border">
        <span className="text-xs font-semibold tracking-wider uppercase text-workspace-muted">
          Search in Workspace
        </span>
        <button
          onClick={onClose}
          className="text-xs text-zinc-500 hover:text-zinc-300"
        >
          Close
        </button>
      </div>

      {!hasWorkspace ? (
        <div className="flex-1 flex flex-col items-center justify-center text-center p-5 gap-3">
          <Search className="w-8 h-8 text-zinc-600 stroke-[1.4]" />
          <div className="space-y-1">
            <div className="text-xs font-medium text-zinc-300">No Workspace Open</div>
            <p className="text-[11px] text-zinc-500 leading-relaxed">
              Open a workspace folder to search across your Markdown notes.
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
      ) : (
        <>
          <form onSubmit={handleSearch} className="p-3 border-b border-workspace-border">
            <div className="relative">
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search all files..."
                className="w-full bg-workspace-surface border border-workspace-border rounded px-2.5 py-1.5 pl-8 text-xs text-workspace-text focus:outline-none focus:border-workspace-accent"
              />
              <Search className="w-3.5 h-3.5 text-workspace-muted absolute left-2.5 top-2.5" />
            </div>
          </form>

          <div className="flex-1 overflow-y-auto p-2">
            {loading && (
              <div className="flex items-center justify-center p-8 text-workspace-muted gap-2 text-xs">
                <Loader2 className="w-4 h-4 animate-spin text-workspace-accent" />
                Searching workspace...
              </div>
            )}

            {!loading && hasSearched && results.length === 0 && (
              <div className="p-4 text-center text-xs text-zinc-500">
                No matches found for "{query}"
              </div>
            )}

            {!loading &&
              results.map((res) => (
                <div key={res.path} className="mb-3">
                  <div
                    onClick={() => onOpenFile(res.path)}
                    className="flex items-center gap-1.5 px-1 py-1 hover:bg-workspace-surface rounded cursor-pointer text-xs font-medium text-blue-400 truncate"
                  >
                    <FileText className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">{res.path}</span>
                    <span className="ml-auto text-[10px] text-zinc-500">
                      {res.matches.length}
                    </span>
                  </div>

                  <div className="pl-3 mt-1 space-y-0.5">
                    {res.matches.map((m, idx) => (
                      <div
                        key={idx}
                        onClick={() => onOpenFile(res.path, m.lineNumber)}
                        className="flex items-start gap-2 px-1.5 py-0.5 hover:bg-workspace-surface rounded cursor-pointer text-xs text-workspace-muted hover:text-workspace-text"
                      >
                        <span className="text-[10px] text-zinc-500 shrink-0 mt-0.5 w-6 text-right">
                          {m.lineNumber}:
                        </span>
                        <span className="truncate text-[11px] font-mono">
                          {m.lineContent.trim()}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
          </div>
        </>
      )}
    </div>
  );
};
