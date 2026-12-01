import React, { useMemo, useState } from 'react';
import { GitCommitDetail, GitCommitNode, GitHistory } from '../../types/workspace';
import { fetchGitCommitDetail } from '../../utils/api';
import {
  GitBranch,
  Tag,
  GitCommitHorizontal,
  Loader2,
  Copy,
  Check,
  ChevronDown,
  ChevronRight,
  User,
  Calendar,
} from 'lucide-react';

interface GitGraphViewProps {
  history: GitHistory | null;
  loading: boolean;
  loadingMore: boolean;
  error: string;
  onLoadMore: () => void;
}

const LANE_COLORS = [
  '#f97316', // orange-500
  '#3b82f6', // blue-500
  '#10b981', // emerald-500
  '#a855f7', // purple-500
  '#eab308', // yellow-500
  '#ec4899', // pink-500
  '#06b6d4', // cyan-500
];

interface GraphRowLayout {
  commit: GitCommitNode;
  lane: number;
  color: string;
  incomingLanes: { lane: number; color: string }[];
  outgoingConnections: { fromLane: number; toLane: number; color: string }[];
  maxLanes: number;
}

function computeGraphLayout(commits: GitCommitNode[]): GraphRowLayout[] {
  const activeLanes: (string | null)[] = [];
  const laneColorIndex: number[] = [];
  let nextColor = 0;

  const allocColor = () => {
    const c = nextColor % LANE_COLORS.length;
    nextColor++;
    return c;
  };

  return commits.map((commit) => {
    let lane = activeLanes.indexOf(commit.hash);
    if (lane === -1) {
      lane = activeLanes.indexOf(null);
      if (lane === -1) {
        lane = activeLanes.length;
        activeLanes.push(commit.hash);
        laneColorIndex.push(allocColor());
      } else {
        activeLanes[lane] = commit.hash;
        laneColorIndex[lane] = allocColor();
      }
    }

    const commitColor = LANE_COLORS[laneColorIndex[lane] ?? 0];

    const incomingLanes: { lane: number; color: string }[] = [];
    for (let i = 0; i < activeLanes.length; i++) {
      if (activeLanes[i] !== null) {
        incomingLanes.push({
          lane: i,
          color: LANE_COLORS[laneColorIndex[i] ?? 0],
        });
      }
    }

    // Also clear any duplicate lanes pointing to this same commit (merge convergence)
    const duplicateLanes: number[] = [];
    for (let i = 0; i < activeLanes.length; i++) {
      if (i !== lane && activeLanes[i] === commit.hash) {
        duplicateLanes.push(i);
        activeLanes[i] = null;
      }
    }

    const outgoingConnections: { fromLane: number; toLane: number; color: string }[] = [];

    // Pass-through lanes (other active branches continuing downward)
    for (let i = 0; i < activeLanes.length; i++) {
      if (i !== lane && activeLanes[i] !== null) {
        outgoingConnections.push({
          fromLane: i,
          toLane: i,
          color: LANE_COLORS[laneColorIndex[i] ?? 0],
        });
      }
    }

    // Converging duplicate lanes into this commit
    for (const dup of duplicateLanes) {
      outgoingConnections.push({
        fromLane: dup,
        toLane: lane,
        color: LANE_COLORS[laneColorIndex[dup] ?? 0],
      });
    }

    // Route parents
    if (commit.parents.length === 0) {
      activeLanes[lane] = null;
    } else {
      const firstParent = commit.parents[0];
      const existingFirst = activeLanes.indexOf(firstParent);
      if (existingFirst !== -1 && existingFirst !== lane) {
        // First parent already tracked on another lane: connect and free current lane
        outgoingConnections.push({
          fromLane: lane,
          toLane: existingFirst,
          color: commitColor,
        });
        activeLanes[lane] = null;
      } else {
        activeLanes[lane] = firstParent;
        outgoingConnections.push({
          fromLane: lane,
          toLane: lane,
          color: commitColor,
        });
      }

      // Additional parents (merge commits)
      for (let pIdx = 1; pIdx < commit.parents.length; pIdx++) {
        const parentHash = commit.parents[pIdx];
        let parentLane = activeLanes.indexOf(parentHash);
        if (parentLane === -1) {
          parentLane = activeLanes.indexOf(null);
          if (parentLane === -1) {
            parentLane = activeLanes.length;
            activeLanes.push(parentHash);
            laneColorIndex.push(allocColor());
          } else {
            activeLanes[parentLane] = parentHash;
            laneColorIndex[parentLane] = allocColor();
          }
        }
        outgoingConnections.push({
          fromLane: lane,
          toLane: parentLane,
          color: LANE_COLORS[laneColorIndex[parentLane] ?? 0],
        });
      }
    }

    // Trim trailing null lanes
    while (activeLanes.length > 0 && activeLanes[activeLanes.length - 1] === null) {
      activeLanes.pop();
      laneColorIndex.pop();
    }

    let maxLanes = Math.max(lane + 1, activeLanes.length);
    for (const c of outgoingConnections) {
      maxLanes = Math.max(maxLanes, c.fromLane + 1, c.toLane + 1);
    }

    return {
      commit,
      lane,
      color: commitColor,
      incomingLanes,
      outgoingConnections,
      maxLanes,
    };
  });
}

function fileStatusBadge(status: string): { label: string; className: string } {
  const code = status.charAt(0).toUpperCase();
  switch (code) {
    case 'A':
      return { label: 'A', className: 'text-emerald-400' };
    case 'D':
      return { label: 'D', className: 'text-red-400' };
    case 'R':
      return { label: 'R', className: 'text-sky-400' };
    default:
      return { label: 'M', className: 'text-amber-400' };
  }
}

export const GitGraphView: React.FC<GitGraphViewProps> = ({
  history,
  loading,
  loadingMore,
  error,
  onLoadMore,
}) => {
  const [expandedHash, setExpandedHash] = useState<string | null>(null);
  const [detailsCache, setDetailsCache] = useState<Record<string, GitCommitDetail>>({});
  const [loadingDetailHash, setLoadingDetailHash] = useState<string | null>(null);
  const [copiedHash, setCopiedHash] = useState<string | null>(null);

  const commits = history?.commits || [];
  const rows = useMemo(() => computeGraphLayout(commits), [commits]);

  const maxVisibleLanes = useMemo(() => {
    let m = 1;
    for (const r of rows) {
      if (r.maxLanes > m) m = r.maxLanes;
    }
    return Math.min(m, 6);
  }, [rows]);

  const handleToggleCommit = async (hash: string) => {
    if (expandedHash === hash) {
      setExpandedHash(null);
      return;
    }
    setExpandedHash(hash);
    if (!detailsCache[hash]) {
      setLoadingDetailHash(hash);
      try {
        const detail = await fetchGitCommitDetail(hash);
        setDetailsCache((prev) => ({ ...prev, [hash]: detail }));
      } catch (err) {
        console.error('Failed to load commit details', err);
      } finally {
        setLoadingDetailHash(null);
      }
    }
  };

  const handleCopyHash = (e: React.MouseEvent, hash: string) => {
    e.stopPropagation();
    navigator.clipboard.writeText(hash).catch(() => {});
    setCopiedHash(hash);
    setTimeout(() => setCopiedHash(null), 1500);
  };

  if (loading && commits.length === 0) {
    return (
      <div className="flex-1 flex items-center justify-center text-zinc-500 text-xs gap-2 p-6">
        <Loader2 className="w-4 h-4 animate-spin text-orange-400" />
        <span>Loading Git history...</span>
      </div>
    );
  }

  if (error) {
    return (
      <div className="p-4 text-xs text-red-400">
        Failed to load Git history: {error}
      </div>
    );
  }

  if (commits.length === 0) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center text-center p-6 text-xs text-zinc-500 gap-2">
        <GitCommitHorizontal className="w-7 h-7 text-zinc-600" />
        <span>No commits in this repository yet.</span>
      </div>
    );
  }

  const laneStep = 12;
  const svgWidth = Math.max(20, maxVisibleLanes * laneStep + 8);
  const rowHeight = 40;
  const dotY = 16;

  return (
    <div className="flex-1 flex flex-col min-h-0">
      {/* Compact branches & versions summary */}
      <div className="px-3 py-1.5 border-b border-workspace-border bg-workspace-surface/20 flex items-center justify-between text-[11px] text-zinc-400 shrink-0">
        <span className="flex items-center gap-1">
          <GitBranch className="w-3 h-3 text-blue-400" />
          <span>{history?.branches.length || 0} {history?.branches.length === 1 ? 'branch' : 'branches'}</span>
        </span>
        <span className="flex items-center gap-1">
          <Tag className="w-3 h-3 text-emerald-400" />
          <span>{history?.tags.length || 0} {history?.tags.length === 1 ? 'version' : 'versions'}</span>
        </span>
      </div>

      {/* Scrollable commit tree */}
      <div className="flex-1 overflow-y-auto divide-y divide-workspace-border/40">
        {rows.map((row) => {
          const { commit } = row;
          const isExpanded = expandedHash === commit.hash;
          const detail = detailsCache[commit.hash];
          const isLoadingDetail = loadingDetailHash === commit.hash;
          const dotX = Math.min(row.lane, 5) * laneStep + 10;

          return (
            <div key={commit.hash} className="group">
              <button
                type="button"
                onClick={() => handleToggleCommit(commit.hash)}
                className={`w-full text-left flex items-stretch px-2 py-1 hover:bg-workspace-surface/60 transition-colors ${
                  isExpanded ? 'bg-workspace-surface/50' : ''
                }`}
              >
                {/* SVG Lane Graph */}
                <div className="shrink-0 flex items-start" style={{ width: svgWidth }}>
                  <svg
                    width={svgWidth}
                    height={rowHeight}
                    className="overflow-visible shrink-0"
                  >
                    {/* Incoming vertical lines from top */}
                    {row.incomingLanes.map((inc) => {
                      const x = Math.min(inc.lane, 5) * laneStep + 10;
                      return (
                        <line
                          key={`in-${inc.lane}`}
                          x1={x}
                          y1={0}
                          x2={x}
                          y2={dotY}
                          stroke={inc.color}
                          strokeWidth={1.75}
                          strokeOpacity={0.85}
                        />
                      );
                    })}

                    {/* Outgoing lines / curves to next row */}
                    {row.outgoingConnections.map((conn, idx) => {
                      const x1 = Math.min(conn.fromLane, 5) * laneStep + 10;
                      const x2 = Math.min(conn.toLane, 5) * laneStep + 10;
                      if (x1 === x2) {
                        return (
                          <line
                            key={`out-${idx}`}
                            x1={x1}
                            y1={dotY}
                            x2={x2}
                            y2={rowHeight}
                            stroke={conn.color}
                            strokeWidth={1.75}
                            strokeOpacity={0.85}
                          />
                        );
                      }
                      const midY = dotY + (rowHeight - dotY) * 0.55;
                      return (
                        <path
                          key={`out-${idx}`}
                          d={`M ${x1} ${dotY} C ${x1} ${midY}, ${x2} ${midY}, ${x2} ${rowHeight}`}
                          fill="none"
                          stroke={conn.color}
                          strokeWidth={1.75}
                          strokeOpacity={0.85}
                        />
                      );
                    })}

                    {/* Commit dot */}
                    {commit.isHead && (
                      <circle
                        cx={dotX}
                        cy={dotY}
                        r={5.5}
                        fill="none"
                        stroke={row.color}
                        strokeWidth={1.5}
                        strokeOpacity={0.7}
                      />
                    )}
                    <circle
                      cx={dotX}
                      cy={dotY}
                      r={3.25}
                      fill={row.color}
                      stroke="#18181b"
                      strokeWidth={1}
                    />
                  </svg>
                </div>

                {/* Commit Info */}
                <div className="flex-1 min-w-0 py-1 pr-1 space-y-1">
                  {/* Ref badges (Branches + Version Tags) */}
                  {(commit.branches.length > 0 || commit.tags.length > 0) && (
                    <div className="flex flex-wrap items-center gap-1">
                      {commit.branches.map((branch) => (
                        <span
                          key={`b-${branch}`}
                          className={`inline-flex items-center gap-0.5 px-1.5 py-0 rounded text-[10px] font-mono border ${
                            commit.isHead
                              ? 'bg-orange-500/20 text-orange-300 border-orange-500/40 font-semibold'
                              : 'bg-blue-500/15 text-blue-300 border-blue-500/30'
                          }`}
                        >
                          <GitBranch className="w-2.5 h-2.5 shrink-0" />
                          <span className="truncate max-w-[110px]">{branch}</span>
                        </span>
                      ))}
                      {commit.tags.map((tag) => (
                        <span
                          key={`t-${tag}`}
                          className="inline-flex items-center gap-0.5 px-1.5 py-0 rounded text-[10px] font-mono bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 font-medium"
                        >
                          <Tag className="w-2.5 h-2.5 shrink-0" />
                          <span className="truncate max-w-[90px]">{tag}</span>
                        </span>
                      ))}
                    </div>
                  )}

                  {/* Subject */}
                  <div className="flex items-start justify-between gap-1">
                    <span
                      className="text-xs text-zinc-200 truncate leading-snug"
                      title={commit.subject}
                    >
                      {commit.subject}
                    </span>
                    {isExpanded ? (
                      <ChevronDown className="w-3.5 h-3.5 text-zinc-500 shrink-0 mt-0.5" />
                    ) : (
                      <ChevronRight className="w-3.5 h-3.5 text-zinc-600 group-hover:text-zinc-400 shrink-0 mt-0.5" />
                    )}
                  </div>

                  {/* Meta line */}
                  <div className="flex items-center gap-2 text-[10px] text-zinc-500">
                    <span className="font-mono text-zinc-400">{commit.shortHash}</span>
                    <span>&middot;</span>
                    <span className="truncate">{commit.relDate}</span>
                  </div>
                </div>
              </button>

              {/* Click-to-expand commit details */}
              {isExpanded && (
                <div className="px-3 py-2.5 bg-zinc-950/60 border-t border-workspace-border/60 text-[11px] space-y-2">
                  <div className="flex items-center justify-between gap-2 text-zinc-400">
                    <span className="flex items-center gap-1 truncate">
                      <User className="w-3 h-3 text-zinc-500 shrink-0" />
                      <span className="truncate">{commit.author}</span>
                    </span>
                    <span className="flex items-center gap-1 shrink-0 text-zinc-500">
                      <Calendar className="w-3 h-3 shrink-0" />
                      <span>{commit.date}</span>
                    </span>
                  </div>

                  <div className="flex items-center justify-between gap-2 bg-zinc-900/80 border border-zinc-800 rounded px-2 py-1">
                    <span className="font-mono text-[10px] text-zinc-400 truncate">
                      {commit.hash}
                    </span>
                    <button
                      type="button"
                      onClick={(e) => handleCopyHash(e, commit.hash)}
                      title="Copy full commit hash"
                      className="text-zinc-400 hover:text-zinc-200 shrink-0"
                    >
                      {copiedHash === commit.hash ? (
                        <Check className="w-3 h-3 text-emerald-400" />
                      ) : (
                        <Copy className="w-3 h-3" />
                      )}
                    </button>
                  </div>

                  {isLoadingDetail && (
                    <div className="flex items-center gap-1.5 text-zinc-500 py-1">
                      <Loader2 className="w-3 h-3 animate-spin" />
                      <span>Loading commit details...</span>
                    </div>
                  )}

                  {detail && (
                    <>
                      {detail.body && detail.body.trim() !== commit.subject.trim() && (
                        <pre className="whitespace-pre-wrap font-sans text-[11px] text-zinc-300 bg-zinc-900/60 border border-zinc-800/80 rounded p-2 max-h-32 overflow-y-auto leading-relaxed">
                          {detail.body.trim()}
                        </pre>
                      )}

                      <div>
                        <div className="text-[10px] uppercase tracking-wider text-zinc-500 font-semibold mb-1">
                          Changed Files ({detail.files.length})
                        </div>
                        {detail.files.length === 0 ? (
                          <div className="text-zinc-500 text-[10px]">No file changes</div>
                        ) : (
                          <div className="space-y-0.5 max-h-36 overflow-y-auto">
                            {detail.files.map((f, idx) => {
                              const badge = fileStatusBadge(f.status);
                              return (
                                <div
                                  key={`${f.path}-${idx}`}
                                  className="flex items-center justify-between gap-2 text-[10px] py-0.5"
                                >
                                  <span
                                    className="font-mono text-zinc-300 truncate"
                                    title={f.path}
                                  >
                                    {f.path}
                                  </span>
                                  <span className={`font-mono font-semibold shrink-0 ${badge.className}`}>
                                    {badge.label}
                                  </span>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    </>
                  )}
                </div>
              )}
            </div>
          );
        })}

        {history?.hasMore && (
          <div className="p-3">
            <button
              type="button"
              onClick={onLoadMore}
              disabled={loadingMore}
              className="w-full py-1.5 px-3 rounded bg-workspace-surface hover:bg-workspace-border text-zinc-300 text-xs font-medium transition-colors flex items-center justify-center gap-1.5 disabled:opacity-50"
            >
              {loadingMore ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Loading...</span>
                </>
              ) : (
                <span>Load more commits</span>
              )}
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
